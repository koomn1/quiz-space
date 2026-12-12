import 'dart:async';
import '../arcade/secret_word_progress.dart';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'dart:io';
import 'dart:math' as math;

import 'package:firebase_auth/firebase_auth.dart' as firebase;
import 'package:google_sign_in/google_sign_in.dart';

import '../models/reward_models.dart';
import '../models/profile_models.dart';
import '../models/quiz_models.dart';
import '../security/app_integrity.dart';
import '../security/pinned_http.dart';
import '../services/profile_store.dart';

class AdminOverview {
  const AdminOverview({required this.users, required this.quizzes, required this.completions});

  final int users;
  final int quizzes;
  final int completions;

  factory AdminOverview.fromMap(Map<String, dynamic> map) {
    int parse(dynamic value) => value is num ? value.round() : int.tryParse(value?.toString() ?? '') ?? 0;
    return AdminOverview(users: parse(map['users']), quizzes: parse(map['quizzes']), completions: parse(map['completions']));
  }
}

class NotificationPreferences {
  const NotificationPreferences({this.emailAlerts = true, this.rankUpdates = true, this.weeklyReports = false, this.pushEnabled = true});

  final bool emailAlerts;
  final bool rankUpdates;
  final bool weeklyReports;
  final bool pushEnabled;

  factory NotificationPreferences.fromMap(Map<String, dynamic> map) => NotificationPreferences(
    emailAlerts: map['email_alerts'] != false,
    rankUpdates: map['rank_updates'] != false,
    weeklyReports: map['weekly_reports'] == true,
    pushEnabled: map['push_enabled'] != false,
  );
}

class MobileSessionException implements Exception {
  const MobileSessionException(this.message);

  final String message;

  @override
  String toString() => message;
}

enum MobileAuthNoticeKind { success, error }

/// A fresh idempotency key for one quiz attempt.
///
/// The submit RPC is idempotent on this key, so a retry of the same attempt (a
/// save that timed out on the phone but landed on the server) returns the
/// completion that is already stored instead of writing a second one and paying
/// the points twice. Random rather than time-based, so two attempts started in
/// the same millisecond cannot collide.
String newQuizAttemptKey() {
  final random = math.Random.secure();
  final bytes = List<int>.generate(16, (_) => random.nextInt(256));
  return 'att-${bytes.map((byte) => byte.toRadixString(16).padLeft(2, '0')).join()}';
}

class MobileAuthNotice {
  const MobileAuthNotice({required this.email, required this.message, required this.kind});

  final String email;
  final String message;
  final MobileAuthNoticeKind kind;
}

class QuizSpaceRepository {
  QuizSpaceRepository({required this.supabaseUrl, required this.supabaseAnonKey});

  final String supabaseUrl;
  final String supabaseAnonKey;

  Stream<firebase.User?> get authChanges => firebase.FirebaseAuth.instance.authStateChanges();

  firebase.User? get currentUser => firebase.FirebaseAuth.instance.currentUser;

  static bool _googleInitialized = false;
  MobileAuthNotice? _pendingAuthNotice;

  MobileAuthNotice? takePendingAuthNotice() {
    final notice = _pendingAuthNotice;
    _pendingAuthNotice = null;
    return notice;
  }

  Future<AdminOverview> loadAdminOverview() async {
    final payload = await _invokeMobileSession(action: 'admin_overview');
    final overview = _asMap(payload['overview']);
    if (overview == null) throw const MobileSessionException('الصلاحية الإدارية مطلوبة.');
    return AdminOverview.fromMap(overview);
  }

  /// The server's verdict on one committed answer. The answer key never reaches
  /// the phone: check_quiz_answer decides and returns right or wrong only, so
  /// the app can colour the pick without carrying the answer sheet.
  Future<bool?> checkAnswer({
    required String quizId,
    required int questionIndex,
    required int selectedIndex,
  }) async {
    final payload = await _invokeMobileSession(
      action: 'check_answer',
      extra: {
        'quiz_id': quizId.trim(),
        'question_index': questionIndex,
        'selected_index': selectedIndex,
      },
    );
    final check = _asMap(payload['check']);
    final correct = check?['correct'];
    return correct is bool ? correct : null;
  }

  /// Objective questions in the bank whose answer key the server could not
  /// resolve. The app shows these as a worklist, because a keyless question is
  /// a human fix, not something the client should guess at.
  Future<List<Map<String, dynamic>>> loadAdminQuizKeyProblems({int limit = 50}) async {
    final payload = await _invokeMobileSession(action: 'admin_quiz_key_problems', extra: {'limit': limit});
    final rows = payload['problems'];
    if (rows is! List) return const [];
    return rows.whereType<Map>().map((item) => Map<String, dynamic>.from(item)).toList(growable: false);
  }

  /// One quiz with the server's own verdict on every question's key.
  Future<Map<String, dynamic>> loadAdminQuizAudit(String quizId) async {
    final payload = await _invokeMobileSession(action: 'admin_quiz_audit', quizId: quizId.trim());
    final audit = _asMap(payload['audit']);
    if (audit == null) throw const MobileSessionException('تعذر قراءة أسئلة الاختبار.');
    return audit;
  }

  /// Saves an edit through the server function, which re-derives the keys.
  Future<Map<String, dynamic>> adminUpdateQuiz(String quizId, Map<String, dynamic> patch) async {
    final payload = await _invokeMobileSession(
      action: 'admin_quiz_edit',
      quizId: quizId.trim(),
      extra: {'patch': patch},
    );
    final quiz = _asMap(payload['quiz']);
    if (quiz == null) throw const MobileSessionException('تعذر حفظ التعديل.');
    return quiz;
  }

  Future<NotificationPreferences> loadNotificationPreferences() async {
    final payload = await _invokeMobileSession(action: 'notification_preferences');
    final preferences = _asMap(payload['preferences']);
    return NotificationPreferences.fromMap(preferences ?? const {});
  }

  /// The one star bank, as the app's session function reports it for the
  /// signed-in account. The same row the web plays into.
  Future<RewardBalance> loadRewardBalance() async {
    final payload = await _invokeMobileSession(action: 'reward_balance');
    final balance = _asMap(payload['balance']);
    if (balance == null) throw const MobileSessionException('تعذر تحميل رصيد النجوم دلوقتي.');
    return RewardBalance.fromMap(balance);
  }

  /// Stars for a finished arcade game. The caps (three a level, nine a day per
  /// game) are the database's, not the app's.
  Future<Map<String, dynamic>> awardGameStars({required String game, required int level, required int stars}) async {
    final payload = await _invokeMobileSession(action: 'award_game_stars', extra: {
      'game': game,
      'level': level,
      'stars': stars,
    });
    final award = _asMap(payload['award']);
    if (award == null) throw const MobileSessionException('تعذر تسجيل نجوم اللعبة دلوقتي.');
    return award;
  }

  /// The member's place in the «كلمة السر» ladder: every stage cleared, the
  /// stars each one paid, and the stage that opens next. The same rows the site
  /// plays into, so a stage cleared here is cleared on the web.
  Future<SecretWordProgress?> loadSecretWordProgress() async {
    final payload = await _invokeMobileSession(action: 'secret_word_progress');
    final progress = _asMap(payload['progress']);
    if (progress == null) return null;
    return SecretWordProgress.fromServer(progress);
  }

  /// Records a cleared stage. The server decides whether the stage was open and
  /// what it pays; the app only says what it played, the same as the site.
  Future<SecretWordProgress?> clearSecretWordStage({
    required int stage,
    required int score,
    required int hintsUsed,
    required int wrongAttempts,
  }) async {
    final payload = await _invokeMobileSession(action: 'secret_word_clear_stage', extra: {
      'stage': stage,
      'score': score,
      'hints_used': hintsUsed,
      'wrong_attempts': wrongAttempts,
    });
    final progress = _asMap(payload['progress']);
    if (progress == null) return null;
    return SecretWordProgress.fromServer(progress);
  }

  /// Plays left today per game, as the database counts them. The same rows the
  /// web plays into: a play spent in the app is spent on the site too.
  Future<Map<String, MiniGameAllowance>> loadMiniGameAllowances() async {
    final payload = await _invokeMobileSession(action: 'mini_game_allowance');
    final allowance = _asMap(payload['allowance']);
    if (allowance == null) throw const MobileSessionException('تعذر تحميل محاولاتك دلوقتي.');
    final result = <String, MiniGameAllowance>{};
    allowance.forEach((game, value) {
      final row = _asMap(value);
      if (row != null) result[game] = MiniGameAllowance.fromMap(row);
    });
    return result;
  }

  /// Records a finished run and returns what the database paid for it. Only the
  /// score is sent: the day, the daily limit, the coins and the XP are the
  /// row's, exactly as on the web.
  Future<MiniGamePlay> claimMiniGamePlay({required String game, required int score}) async {
    final payload = await _invokeMobileSession(action: 'claim_mini_game_play', extra: {
      'game': game,
      'score': score,
    });
    final play = _asMap(payload['play']);
    if (play == null) throw const MobileSessionException('تعذر تسجيل الجولة دلوقتي.');
    return MiniGamePlay.fromMap(play);
  }

  /// Opens the daily mystery box for the signed-in player. The server owns the
  /// cycle, the streak and the payout; a second call the same UTC day comes
  /// back with claimed false and no coins.
  Future<DailyGiftResult> claimDailyGift() async {
    final payload = await _invokeMobileSession(action: 'claim_daily_gift');
    final gift = _asMap(payload['gift']);
    if (gift == null) throw const MobileSessionException('تعذر فتح الصندوق دلوقتي.');
    return DailyGiftResult.fromMap(gift);
  }

  /// Spins the daily wheel. The server picks and grants the prize; the app only
  /// learns which slice won, and a second spin the same UTC day comes back with
  /// claimed false and alreadyClaimed true.
  Future<LuckyWheelResult> claimLuckyWheel() async {
    final payload = await _invokeMobileSession(action: 'claim_lucky_wheel');
    final wheel = _asMap(payload['wheel']);
    if (wheel == null) throw const MobileSessionException('تعذر لف العجلة دلوقتي.');
    return LuckyWheelResult.fromMap(wheel);
  }

  /// Trades [stars] for coins at the store's fixed rate.
  Future<StarExchangeResult> exchangeStarsForCoins(int stars) async {
    final payload = await _invokeMobileSession(action: 'exchange_stars_for_coins', extra: {'stars': stars});
    final exchange = _asMap(payload['exchange']);
    if (exchange == null) throw const MobileSessionException('التحويل مش متاح دلوقتي، جرّب تاني بعد شوية.');
    return StarExchangeResult.fromMap(exchange);
  }

  /// The shelf: the site's active rows, each with whether this member owns it.
  Future<List<StoreItem>> loadStoreItems() async {
    final payload = await _invokeMobileSession(action: 'store_items');
    final items = payload['items'];
    if (items is! List) throw const MobileSessionException('تعذر تحميل المتجر دلوقتي.');
    return items
        .whereType<Map>()
        .map((row) => StoreItem.fromMap(Map<String, dynamic>.from(row)))
        .where((item) => item.id.isNotEmpty)
        .toList(growable: false);
  }

  /// Buying is the server's: it checks the price, the balance and the plan, and
  /// writes the inventory row the site writes.
  Future<StorePurchase> purchaseStoreItem(String itemId) async {
    final payload = await _invokeMobileSession(action: 'store_purchase_item', extra: {'item_id': itemId});
    final purchase = _asMap(payload['purchase']);
    if (purchase == null) throw const MobileSessionException('الشراء مش متاح دلوقتي، جرّب تاني بعد شوية.');
    return StorePurchase.fromMap(purchase);
  }

  Future<NotificationPreferences> saveNotificationPreferences(NotificationPreferences preferences) async {
    final payload = await _invokeMobileSession(action: 'notification_preferences', extra: {
      'write': true,
      'email_alerts': preferences.emailAlerts,
      'rank_updates': preferences.rankUpdates,
      'weekly_reports': preferences.weeklyReports,
      'push_enabled': preferences.pushEnabled,
    });
    final result = _asMap(payload['preferences']);
    if (result == null) throw const MobileSessionException('تعذر حفظ تفضيلات الإشعارات.');
    return NotificationPreferences.fromMap(result);
  }

  Future<void> sendPasswordReset({required String email}) async {
    final normalizedEmail = email.trim();
    if (!normalizedEmail.contains('@')) throw const MobileSessionException('اكتب بريدًا إلكترونيًا صحيحًا.');
    await firebase.FirebaseAuth.instance.sendPasswordResetEmail(email: normalizedEmail);
  }

  Future<void> signIn({required String email, required String password}) async {
    final credential = await firebase.FirebaseAuth.instance.signInWithEmailAndPassword(
      email: email.trim(),
      password: password,
    );
    final user = credential.user;
    if (user == null) throw firebase.FirebaseAuthException(code: 'user-not-found');
    if (!user.emailVerified) {
      _pendingAuthNotice = MobileAuthNotice(
        email: email.trim(),
        message: 'الحساب غير مؤكّد. افتح رسالة التأكيد في بريدك ثم ارجع وسجّل الدخول مرة أخرى.',
        kind: MobileAuthNoticeKind.error,
      );
      await firebase.FirebaseAuth.instance.signOut();
      throw firebase.FirebaseAuthException(code: 'email-not-verified');
    }
  }

  Future<void> signUp({required String email, required String password}) async {
    final normalizedEmail = email.trim();
    final credential = await firebase.FirebaseAuth.instance.createUserWithEmailAndPassword(
      email: normalizedEmail,
      password: password,
    );
    await credential.user?.sendEmailVerification();
    _pendingAuthNotice = MobileAuthNotice(
      email: normalizedEmail,
      message: 'تم إرسال رسالة تأكيدية للحساب. من فضلك افتح بريدك الإلكتروني واستكشف الرسالة، ثم ارجع وسجّل الدخول.',
      kind: MobileAuthNoticeKind.success,
    );
    await firebase.FirebaseAuth.instance.signOut();
  }

  Future<void> signInWithGoogle() async {
    if (!_googleInitialized) {
      const serverClientId = String.fromEnvironment('GOOGLE_SERVER_CLIENT_ID');
      await GoogleSignIn.instance.initialize(
        serverClientId: serverClientId.isEmpty ? null : serverClientId,
      );
      _googleInitialized = true;
    }

    final googleUser = await GoogleSignIn.instance.authenticate();
    final googleAuth = googleUser.authentication;
    final idToken = googleAuth.idToken;
    if (idToken == null || idToken.isEmpty) {
      throw firebase.FirebaseAuthException(code: 'missing-google-id-token');
    }

    final credential = firebase.GoogleAuthProvider.credential(idToken: idToken);
    await firebase.FirebaseAuth.instance.signInWithCredential(credential);
  }

  Future<void> signOut() async {
    await GoogleSignIn.instance.signOut();
    await firebase.FirebaseAuth.instance.signOut();
  }

  /// Verifies Firebase and lets the server resolve the legacy QuizSpace UID.
  /// The app never rewrites users.uid and never uses a service-role key.
  Future<void> prepareDataSession() async {
    final payload = await _invokeMobileSession();
    final appUid = (payload['app_user_uid'] ?? '').toString().trim();
    if (appUid.isEmpty || _asMap(payload['profile']) == null) {
      throw const MobileSessionException('تعذر تجهيز بيانات حساب QuizSpace الآن. حاول مرة أخرى.');
    }
  }

  static const _profileStore = ProfileStore();

  Future<ProfileModel> loadOwnProfile() async {
    final payload = await _invokeMobileSession();
    final profile = _profileFromPayload(payload);
    if (profile == null) {
      throw const MobileSessionException('بيانات الحساب غير مكتملة. حاول مرة أخرى.');
    }
    // The device keeps what the server just said, so the next cold start has
    // something true to draw while it asks again.
    final envelope = _asMap(payload['profile']);
    final appUid = (payload['app_user_uid'] ?? '').toString().trim();
    if (envelope != null) {
      await _profileStore.save({'app_user_uid': appUid, 'profile': envelope});
    }
    return profile;
  }

  /// Writes the device's copy without a network read. Tests seed a cold start
  /// with it; nothing in the app calls it.
  @visibleForTesting
  Future<void> debugSeedProfileCache(Map<String, dynamic> envelope) =>
      _profileStore.save(envelope);

  /// The last profile this device was given, or null on a device that has never
  /// had one. It is the server's own answer, not a guess: the plan, the name and
  /// the counts are what the last read returned.
  Future<ProfileModel?> cachedOwnProfile() async {
    final stored = await _profileStore.load();
    if (stored == null) return null;
    return _profileFromPayload(stored);
  }

  ProfileModel? _profileFromPayload(Map<String, dynamic> payload) {
    final appUid = (payload['app_user_uid'] ?? '').toString().trim();
    final envelope = _asMap(payload['profile']);
    if (appUid.isEmpty || envelope == null) return null;
    return ProfileModel.fromMaps(
      id: appUid,
      user: _asMap(envelope['user']) ?? <String, dynamic>{},
      quizzes: _asListOfMaps(envelope['quizzes']),
      completions: _asListOfMaps(envelope['completions']),
    );
  }

  Future<List<QuizModel>> loadPublicQuizzes({String search = '', String category = '', int limit = 20}) async {
    final payload = await _invokeMobileSession(
      action: 'public_quizzes',
      extra: {
        'search': search.trim().substring(0, search.trim().length > 120 ? 120 : search.trim().length),
        'category': category.trim().substring(0, category.trim().length > 80 ? 80 : category.trim().length),
        'limit': limit.clamp(1, 40),
      },
    );
    return _asListOfMaps(payload['quizzes']).map(QuizModel.fromMap).where((item) => item.id.isNotEmpty).toList(growable: false);
  }

  /// Deletes a quiz the member owns. The server decides whether this account may:
  /// it deletes only where the quiz's creator is the caller, and answers false
  /// otherwise, so the app never deletes on its own authority.
  Future<bool> deleteQuiz(String quizId) async {
    final payload = await _invokeMobileSession(action: 'delete_quiz', extra: {'quiz_id': quizId});
    return payload['deleted'] == true;
  }

  Future<QuizDetailModel> loadQuizDetails(String quizId) async {
    final normalizedQuizId = quizId.trim();
    if (normalizedQuizId.isEmpty) throw const MobileSessionException('رقم الاختبار غير صحيح.');
    final payload = await _invokeMobileSession(action: 'quiz_detail', quizId: normalizedQuizId);
    final quiz = _asMap(payload['quiz']);
    if (quiz == null) throw const MobileSessionException('بيانات الاختبار غير مكتملة.');
    return QuizDetailModel.fromMap(quiz);
  }

  Future<QuizDetailModel> createQuiz({
    required String title,
    required String description,
    required String category,
    required List<Map<String, dynamic>> questions,
  }) async {
    final normalizedTitle = title.trim();
    if (normalizedTitle.length < 2 || normalizedTitle.length > 160) {
      throw const MobileSessionException('اسم الاختبار لازم يكون بين حرفين و160 حرفًا.');
    }
    if (questions.isEmpty || questions.length > 200) {
      throw const MobileSessionException('الاختبار لازم يحتوي من سؤال واحد إلى 200 سؤال.');
    }
    final payload = await _invokeMobileSession(
      action: 'create_quiz',
      extra: {
        'title': normalizedTitle,
        'description': description.trim(),
        'category': category.trim().isEmpty ? 'عام' : category.trim(),
        'questions': questions,
      },
    );
    final quiz = _asMap(payload['quiz']);
    if (quiz == null) throw const MobileSessionException('تعذر حفظ الاختبار.');
    return QuizDetailModel.fromMap(quiz);
  }

  /// The quiz as its maker left it, answer key included, so the creator screen
  /// can open already filled. The server answers this for the quiz's own maker
  /// (and for an admin); anyone else is refused there, not here.
  Future<QuizDetailModel> loadQuizEditDraft(String quizId) async {
    final normalized = quizId.trim();
    if (normalized.isEmpty) throw const MobileSessionException('رقم الاختبار غير صحيح.');
    try {
      final payload = await _invokeMobileSession(action: 'quiz_edit_draft', quizId: normalized);
      final quiz = _asMap(payload['quiz']);
      if (quiz == null) throw const MobileSessionException('تعذر فتح الاختبار للتعديل.');
      return QuizDetailModel.fromMap(quiz);
    } on MobileSessionException catch (error) {
      throw _ownerRefusal(error);
    }
  }

  /// The server's refusals, in words a member reads. The code it sends is for
  /// the app, not for the screen.
  MobileSessionException _ownerRefusal(MobileSessionException error) {
    if (error.message == 'not_owner') {
      return const MobileSessionException('الاختبار ده مش من اختباراتك، فمش هينفع تعدله.');
    }
    if (error.message == 'quiz_not_found') {
      return const MobileSessionException('الاختبار ده مش موجود، يمكن اتحذف.');
    }
    return error;
  }

  /// Saves a maker's edit of their own quiz. The server applies the patch only
  /// when the quiz's creator is the caller, so this cannot change someone
  /// else's quiz however it is called.
  Future<QuizDetailModel> updateOwnQuiz({
    required String quizId,
    required String title,
    required String description,
    required String category,
    required List<Map<String, dynamic>> questions,
  }) async {
    final normalizedQuizId = quizId.trim();
    if (normalizedQuizId.isEmpty) throw const MobileSessionException('رقم الاختبار غير صحيح.');
    final normalizedTitle = title.trim();
    if (normalizedTitle.length < 2 || normalizedTitle.length > 160) {
      throw const MobileSessionException('اسم الاختبار لازم يكون بين حرفين و160 حرفًا.');
    }
    if (questions.isEmpty || questions.length > 200) {
      throw const MobileSessionException('الاختبار لازم يحتوي من سؤال واحد إلى 200 سؤال.');
    }
    try {
      final payload = await _invokeMobileSession(
        action: 'update_quiz',
        quizId: normalizedQuizId,
        extra: {
          'patch': {
            'title': normalizedTitle,
            'description': description.trim(),
            'category': category.trim().isEmpty ? 'عام' : category.trim(),
            'questions': questions,
          },
        },
      );
      final quiz = _asMap(payload['quiz']);
      if (quiz == null) throw const MobileSessionException('تعذر حفظ التعديل.');
      return QuizDetailModel.fromMap(quiz);
    } on MobileSessionException catch (error) {
      throw _ownerRefusal(error);
    }
  }

  /// Hands the phone a signed URL for its own folder in the extraction bucket.
  ///
  /// The app has no Supabase session, so it cannot write to storage directly.
  /// The server checks the type and the 12 MB cap the web flow uses and signs
  /// one path under this user's uid; the bytes then go straight from the phone
  /// to storage.
  Future<Map<String, dynamic>> requestExtractionUpload({
    required String fileName,
    required String mimeType,
    required int byteSize,
  }) async {
    final payload = await _invokeMobileSession(
      action: 'extraction_upload_url',
      extra: {
        'file_name': fileName,
        'mime_type': mimeType,
        'byte_size': byteSize,
      },
    );
    final upload = _asMap(payload['upload']);
    if (upload == null) throw const MobileSessionException('تعذر تجهيز رفع الملف. حاول مرة أخرى.');
    return upload;
  }

  Future<Map<String, dynamic>> updateOwnProfile({
    required String name,
    required String bio,
    required String location,
  }) async {
    final payload = await _invokeMobileSession(
      action: 'update_profile',
      extra: {
        'name': name.trim(),
        'bio': bio.trim(),
        'location': location.trim(),
      },
    );
    final user = _asMap(payload['user']);
    if (user == null) throw const MobileSessionException('تعذر حفظ بيانات البروفايل.');
    return user;
  }

  Future<Map<String, dynamic>> submitQuizAttempt({
    required String quizId,
    required List<String?> answers,
    int? rating,
    String feedback = '',
    String? clientAttemptKey,
  }) async {
    final normalizedQuizId = quizId.trim();
    if (normalizedQuizId.isEmpty) throw const MobileSessionException('رقم الاختبار غير صحيح.');
    final attemptKey = (clientAttemptKey ?? '').trim();
    final payload = await _invokeMobileSession(
      action: 'submit_attempt',
      extra: {
        'quiz_id': normalizedQuizId,
        'answers': answers,
        if (rating != null) 'rating': rating,
        if (feedback.trim().isNotEmpty) 'feedback': feedback.trim(),
        // Same key on every save of this attempt: the server returns the stored
        // completion for a repeat instead of writing another one.
        if (attemptKey.isNotEmpty) 'client_attempt_key': attemptKey,
      },
    );
    final completion = _asMap(payload['completion']);
    if (completion == null) throw const MobileSessionException('تعذر حفظ المحاولة.');
    return completion;
  }

  Future<List<TakerModel>> loadQuizTakers(String quizId) async {
    final normalizedQuizId = quizId.trim();
    if (normalizedQuizId.isEmpty) return const [];

    final payload = await _invokeMobileSession(action: 'quiz_takers', quizId: normalizedQuizId);
    final rows = _asListOfMaps(payload['takers']);
    return rows.map(TakerModel.fromMap).toList(growable: false);
  }

  /// The ranked board, computed on the server. get_leaderboard orders by the
  /// same public.users.xp the profile and the points system read, so the app
  /// never sorts or invents a ranking of its own. The roster call it replaces
  /// returned no points column at all, which is why every row used to read 0.
  Future<List<LeaderboardUser>> loadGlobalLeaderboard({int limit = 35}) async {
    AppIntegrityGuard.ensureGenuine();
    if (supabaseUrl.trim().isEmpty || supabaseAnonKey.trim().isEmpty) {
      throw const MobileSessionException('إعداد التطبيق غير مكتمل.');
    }
    final endpoint = Uri.parse('${supabaseUrl.replaceFirst(RegExp(r'/+$'), '')}/rest/v1/rpc/get_leaderboard');
    final httpClient = createPinnedHttpClient(connectionTimeout: const Duration(seconds: 8));
    try {
      final request = await httpClient.postUrl(endpoint).timeout(const Duration(seconds: 12));
      request.headers
        ..set(HttpHeaders.contentTypeHeader, 'application/json')
        ..set(HttpHeaders.acceptHeader, 'application/json')
        ..set('apikey', supabaseAnonKey)
        ..set(HttpHeaders.authorizationHeader, 'Bearer $supabaseAnonKey');
      request.add(utf8.encode(jsonEncode({'p_limit': limit})));
      final httpResponse = await request.close().timeout(const Duration(seconds: 18));
      final rawBody = await httpResponse.transform(utf8.decoder).join().timeout(const Duration(seconds: 8));
      if (httpResponse.statusCode < 200 || httpResponse.statusCode >= 300) {
        throw const MobileSessionException('مش قادرين نجيب لوحة المتصدرين دلوقتي. جرّب تاني.');
      }
      final decoded = rawBody.trim().isEmpty ? const <dynamic>[] : jsonDecode(rawBody);
      final rows = decoded is List ? decoded.whereType<Map>() : const <Map>[];
      final users = rows
          .map((row) => LeaderboardUser.fromMap(Map<String, dynamic>.from(row)))
          .where((user) => user.userId.isNotEmpty || user.name.isNotEmpty)
          .toList();
      users.sort((a, b) => b.xp.compareTo(a.xp));
      return users.take(limit).toList(growable: false);
    } on MobileSessionException {
      rethrow;
    } on TamperedBuildException {
      throw const MobileSessionException(tamperedBuildMessage);
    } on HandshakeException {
      throw const MobileSessionException(pinnedTransportMessage);
    } on SocketException {
      throw const MobileSessionException('تعذر الاتصال بالخادم. تحقق من الإنترنت وحاول مرة أخرى.');
    } on TimeoutException {
      throw const MobileSessionException('الخادم اتأخر في الرد. حاول مرة أخرى.');
    } on FormatException {
      throw const MobileSessionException('وصل رد غير مكتمل من الخادم. حاول مرة أخرى.');
    } finally {
      httpClient.close(force: true);
    }
  }

  /// The device's FCM token is registered through the session function, which
  /// is the only place that knows who the Firebase token belongs to.
  Future<void> registerDeviceToken(String token, {String platform = 'android', String? appVersion}) async {
    await _invokeMobileSession(action: 'register_device_token', extra: {
      'token': token,
      'platform': platform,
      if (appVersion != null && appVersion.isNotEmpty) 'app_version': appVersion,
    });
  }

  Future<void> unregisterDeviceToken(String token) async {
    await _invokeMobileSession(action: 'unregister_device_token', extra: {'token': token});
  }

  Future<Map<String, dynamic>> _invokeMobileSession({String action = 'bootstrap', String? quizId, Map<String, dynamic>? extra}) async {
    AppIntegrityGuard.ensureGenuine();
    final user = currentUser;
    if (user == null) {
      throw const MobileSessionException('يجب تسجيل الدخول أولًا.');
    }
    if (supabaseUrl.trim().isEmpty || supabaseAnonKey.trim().isEmpty) {
      throw const MobileSessionException('إعداد التطبيق غير مكتمل.');
    }

    final token = await user.getIdToken(true);
    if (token == null || token.isEmpty) {
      throw const MobileSessionException('تعذر تأمين جلسة الحساب. سجّل الدخول مرة أخرى.');
    }

    final endpoint = Uri.parse('${supabaseUrl.replaceFirst(RegExp(r'/+$'), '')}/functions/v1/mobile-firebase-session-v2');
    final httpClient = createPinnedHttpClient(connectionTimeout: const Duration(seconds: 8));
    try {
      final request = await httpClient.postUrl(endpoint).timeout(const Duration(seconds: 12));
      request.headers
        ..set(HttpHeaders.contentTypeHeader, 'application/json')
        ..set(HttpHeaders.acceptHeader, 'application/json')
        ..set('apikey', supabaseAnonKey)
        ..set(HttpHeaders.authorizationHeader, 'Bearer $token');
      request.add(utf8.encode(jsonEncode({
        'action': action,
        if (quizId != null) 'quiz_id': quizId,
        ...?extra,
      })));

      final httpResponse = await request.close().timeout(const Duration(seconds: 18));
      final rawBody = await httpResponse.transform(utf8.decoder).join().timeout(const Duration(seconds: 8));
      Map<String, dynamic> body = <String, dynamic>{};
      if (rawBody.trim().isNotEmpty) {
        final decoded = jsonDecode(rawBody);
        if (decoded is Map) body = Map<String, dynamic>.from(decoded);
      }

      if (httpResponse.statusCode < 200 || httpResponse.statusCode >= 300) {
        final serverMessage = (body['error'] ?? '').toString().trim();
        throw MobileSessionException(
          serverMessage.isEmpty ? 'تعذر تحميل حسابك الآن. تحقق من الإنترنت وحاول مرة أخرى.' : serverMessage,
        );
      }
      return body;
    } on MobileSessionException {
      rethrow;
    } on TamperedBuildException {
      throw const MobileSessionException(tamperedBuildMessage);
    } on HandshakeException {
      throw const MobileSessionException(pinnedTransportMessage);
    } on SocketException {
      throw const MobileSessionException('تعذر الاتصال بالخادم. تحقق من الإنترنت وحاول مرة أخرى.');
    } on TimeoutException {
      throw const MobileSessionException('الخادم اتأخر في الرد. حاول مرة أخرى.');
    } on FormatException {
      throw const MobileSessionException('وصل رد غير مكتمل من الخادم. حاول مرة أخرى.');
    } catch (_) {
      throw const MobileSessionException('تعذر تحميل حسابك الآن. تحقق من الإنترنت وحاول مرة أخرى.');
    } finally {
      httpClient.close(force: true);
    }
  }

  static Map<String, dynamic>? _asMap(dynamic value) {
    if (value is Map) return Map<String, dynamic>.from(value);
    return null;
  }

  static List<Map<String, dynamic>> _asListOfMaps(dynamic value) {
    if (value is! List) return const <Map<String, dynamic>>[];
    return value.whereType<Map>().map((item) => Map<String, dynamic>.from(item)).toList(growable: false);
  }
}
