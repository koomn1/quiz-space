class QuizModel {
  const QuizModel({
    required this.id,
    required this.title,
    this.description = '',
    this.creatorName = '',
    this.creatorId = '',
    this.category = 'عام',
    this.totalPlays = 0,
    this.averageRating = 0,
    this.questionsCount = 0,
    this.timeLimit = 0,
    this.creatorPhotoUrl = '',
    this.createdAt,
    this.creatorId = '',
  });

  final String id;
  final String title;
  final String description;
  final String creatorName;

  /// The account that published it, as the server names it. The card's edit and
  /// delete actions are gated on this against the signed-in account.
  final String creatorId;
  final String category;
  final int totalPlays;
  final double averageRating;

  /// Number of questions, when the server sends it (`questions_count`, or the
  /// length of an embedded `questions` array).
  final int questionsCount;

  /// Time limit in minutes; 0 means the quiz is untimed.
  final int timeLimit;

  final String creatorPhotoUrl;

  /// When the quiz was created, when the server sends it. Discover sorts the
  /// newest chip by it, and a row without one keeps its server order.
  final DateTime? createdAt;

  /// The account that published the quiz, as the server names it. The card's
  /// pencil is gated on this against the signed-in account.
  final String creatorId;

  factory QuizModel.fromMap(Map<String, dynamic> map) {
    return QuizModel(
      id: (map['id'] ?? '').toString(),
      title: (map['title'] ?? 'اختبار بدون اسم').toString(),
      description: (map['description'] ?? '').toString(),
      creatorName: (map['creator_name'] ?? map['creatorName'] ?? '').toString(),
      creatorId: (map['creator_id'] ?? map['creatorId'] ?? '').toString(),
      category: (map['category'] ?? 'عام').toString(),
      totalPlays: _asInt(map['total_plays'] ?? map['totalPlays']),
      averageRating: _asDouble(map['avg_rating'] ?? map['averageRating']),
      questionsCount: _asInt(
        map['questions_count'] ?? map['questionsCount'] ?? (map['questions'] is List ? (map['questions'] as List).length : 0),
      ),
      timeLimit: _asInt(map['time_limit'] ?? map['timeLimit']),
      creatorPhotoUrl: (map['creator_photo_url'] ?? map['creatorPhotoUrl'] ?? '').toString(),
      createdAt: DateTime.tryParse((map['created_at'] ?? map['createdAt'] ?? '').toString()),
      creatorId: (map['creator_id'] ?? map['creatorId'] ?? '').toString(),
    );
  }
}

class CompletionModel {
  const CompletionModel({
    required this.score,
    required this.totalQuestions,
    this.createdAt,
  });

  final int score;
  final int totalQuestions;
  final DateTime? createdAt;

  factory CompletionModel.fromMap(Map<String, dynamic> map) {
    return CompletionModel(
      score: _asInt(map['score']),
      totalQuestions: _asInt(map['total_questions'] ?? map['totalQuestions']),
      createdAt: DateTime.tryParse((map['created_at'] ?? map['createdAt'] ?? '').toString()),
    );
  }
}

class ProfileModel {
  const ProfileModel({
    required this.id,
    required this.name,
    required this.customId,
    required this.bio,
    required this.location,
    required this.photoUrl,
    this.activeFrameId = '',
    required this.isPremium,
    required this.isFounder,
    this.isAdmin = false,
    required this.xp,
    required this.createdQuizzes,
    required this.completions,
  });

  final String id;
  final String name;
  final String customId;
  final String bio;
  final String location;
  final String photoUrl;

  /// `users.active_frame_id`: the web profile frame the account has equipped.
  final String activeFrameId;
  final bool isPremium;
  final bool isFounder;
  final bool isAdmin;
  final int xp;
  final List<QuizModel> createdQuizzes;
  final List<CompletionModel> completions;

  int get quizzesTaken => completions.length;

  int get accuracy {
    if (completions.isEmpty) return 0;
    final valid = completions.where((item) => item.totalQuestions > 0);
    if (valid.isEmpty) return 0;
    final ratio = valid.map((item) => item.score / item.totalQuestions).reduce((a, b) => a + b) / valid.length;
    final percentage = (ratio * 100).round();
    return percentage < 0 ? 0 : percentage > 100 ? 100 : percentage;
  }

  factory ProfileModel.fromMaps({
    required String id,
    required Map<String, dynamic> user,
    required List<Map<String, dynamic>> quizzes,
    required List<Map<String, dynamic>> completions,
  }) {
    return ProfileModel(
      id: id,
      name: (user['name'] ?? '').toString(),
      customId: (user['custom_id'] ?? '').toString(),
      bio: (user['bio'] ?? '').toString(),
      location: (user['location'] ?? '').toString(),
      photoUrl: (user['photo_url'] ?? '').toString(),
      activeFrameId: (user['active_frame_id'] ?? '').toString(),
      isPremium: user['is_premium'] == true,
      isFounder: user['is_founder'] == true,
      isAdmin: user['is_admin'] == true,
      xp: _asInt(user['xp']),
      createdQuizzes: quizzes.map(QuizModel.fromMap).where((item) => item.id.isNotEmpty).toList(growable: false),
      completions: completions.map(CompletionModel.fromMap).toList(growable: false),
    );
  }
}

class TakerModel {
  const TakerModel({
    required this.name,
    required this.score,
    required this.totalQuestions,
    required this.attemptsCount,
    this.lastAttemptAt,
  });

  final String name;
  final int score;
  final int totalQuestions;
  final int attemptsCount;
  final DateTime? lastAttemptAt;

  factory TakerModel.fromMap(Map<String, dynamic> map) {
    return TakerModel(
      name: (map['taker_name'] ?? map['takerName'] ?? 'عضو بدون اسم').toString(),
      score: _asInt(map['best_score'] ?? map['score']),
      totalQuestions: _asInt(map['total_questions'] ?? map['totalQuestions']),
      attemptsCount: _asInt(map['attempts_count'] ?? map['attemptNumber'] ?? 1),
      lastAttemptAt: DateTime.tryParse((map['last_attempt_at'] ?? map['created_at'] ?? '').toString()),
    );
  }
}

double _asDouble(dynamic value) {
  if (value is num) return value.toDouble();
  return double.tryParse(value?.toString() ?? '') ?? 0;
}

int _asInt(dynamic value) {
  if (value is int) return value;
  if (value is num) return value.round();
  return int.tryParse(value?.toString() ?? '') ?? 0;
}

/// One row of the global leaderboard (public.get_leaderboard).
class LeaderboardUser {
  const LeaderboardUser({
    required this.userId,
    required this.name,
    this.customId = '',
    this.photoUrl = '',
    this.xp = 0,
    this.accuracy = 0,
    this.quizzesSolved = 0,
    this.isPremium = false,
  });

  final String userId;
  final String name;
  final String customId;
  final String photoUrl;
  final int xp;
  final int accuracy;
  final int quizzesSolved;
  final bool isPremium;

  static int _int(dynamic v) => v is num ? v.toInt() : int.tryParse('${v ?? ''}') ?? 0;

  factory LeaderboardUser.fromMap(Map<String, dynamic> map) => LeaderboardUser(
        userId: '${map['user_id'] ?? map['userId'] ?? map['uid'] ?? map['id'] ?? ''}',
        name: '${map['name'] ?? map['display_name'] ?? ''}'.trim(),
        customId: '${map['custom_id'] ?? map['customId'] ?? ''}',
        photoUrl: '${map['photo_url'] ?? map['photoUrl'] ?? ''}',
        xp: _int(map['xp']),
        accuracy: _int(map['accuracy']),
        quizzesSolved: _int(map['quizzes_solved'] ?? map['quizzesSolved']),
        isPremium: map['is_premium'] == true || map['isPremium'] == true,
      );
}
