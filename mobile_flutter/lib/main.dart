import 'dart:async';
import 'dart:io';

import 'package:firebase_auth/firebase_auth.dart' as firebase;
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'data/quizspace_repository.dart';
import 'design/qs_tokens.dart';
import 'design/qs_widgets.dart';
import 'screens/auth_screen.dart';
import 'screens/native_app_shell.dart';
import 'widgets/update_gate.dart';
import 'services/deep_link_service.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  const supabaseUrl = String.fromEnvironment('SUPABASE_URL');
  const supabaseAnonKey = String.fromEnvironment('SUPABASE_ANON_KEY');

  if (supabaseUrl.isEmpty || supabaseAnonKey.isEmpty) {
    runApp(const QuizSpaceApp(configurationMissing: true));
    return;
  }

  try {
    await Firebase.initializeApp();
    await Supabase.initialize(
      url: supabaseUrl,
      publishableKey: supabaseAnonKey,
      accessToken: () async => firebase.FirebaseAuth.instance.currentUser?.getIdToken(),
    );
    runApp(const QuizSpaceApp());
  } catch (_) {
    runApp(const QuizSpaceApp(configurationMissing: true));
  }
}

class QuizSpaceApp extends StatelessWidget {
  const QuizSpaceApp({super.key, this.configurationMissing = false});

  final bool configurationMissing;

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'QuizSpace',
      debugShowCheckedModeBanner: false,
      theme: QsTheme.light(),
      darkTheme: QsTheme.dark(),
      themeMode: ThemeMode.light,
      home: configurationMissing ? const _ConfigurationScreen() : const _InternetRequiredGate(child: UpdateGate(child: _AuthGate())),
    );
  }
}

class _AuthGate extends StatefulWidget {
  const _AuthGate();

  @override
  State<_AuthGate> createState() => _AuthGateState();
}

class _AuthGateState extends State<_AuthGate> {
  late final QuizSpaceRepository _repository;
  StreamSubscription<firebase.User?>? _authSubscription;
  firebase.User? _user;
  bool _initializing = true;

  @override
  void initState() {
    super.initState();
    DeepLinkService.instance.start();
    _repository = QuizSpaceRepository(
      supabaseUrl: const String.fromEnvironment('SUPABASE_URL'),
      supabaseAnonKey: const String.fromEnvironment('SUPABASE_ANON_KEY'),
    );
    _user = _repository.currentUser;
    _authSubscription = _repository.authChanges.listen(_onAuthChanged);
    _initializing = false;
  }

  void _onAuthChanged(firebase.User? user) {
    if (!mounted) return;
    setState(() => _user = user);
  }

  @override
  void dispose() {
    _authSubscription?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (_initializing) return const _AuthLoadingView(label: 'بنجهز جلستك...');
    final user = _user;
    if (user == null) return AuthScreen(repository: _repository);

    return NativeAppShell(repository: _repository);
  }
}

class _InternetRequiredGate extends StatefulWidget {
  const _InternetRequiredGate({required this.child});

  final Widget child;

  @override
  State<_InternetRequiredGate> createState() => _InternetRequiredGateState();
}

class _InternetRequiredGateState extends State<_InternetRequiredGate> {
  bool _checking = true;
  bool _online = false;

  @override
  void initState() {
    super.initState();
    _checkConnection();
  }

  Future<void> _checkConnection() async {
    if (mounted) setState(() => _checking = true);
    var online = false;
    final client = HttpClient()..connectionTimeout = const Duration(seconds: 5);
    try {
      final request = await client.getUrl(Uri.parse('https://quiz-space.live/')).timeout(const Duration(seconds: 7));
      final response = await request.close().timeout(const Duration(seconds: 7));
      await response.drain<void>();
      online = true;
    } catch (_) {
      online = false;
    } finally {
      client.close(force: true);
    }
    if (mounted) setState(() { _online = online; _checking = false; });
  }

  @override
  Widget build(BuildContext context) {
    if (_checking) return const _AuthLoadingView(label: 'بنتأكد من الاتصال بالإنترنت...');
    if (_online) return widget.child;
    final t = context.qs;
    return Scaffold(
      backgroundColor: t.canvas,
      body: SafeArea(
        child: Center(
          child: Padding(
            padding: const EdgeInsets.all(28),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              Image.asset('assets/quizspace-logo.webp', width: 86, height: 86),
              const SizedBox(height: 20),
              Text('الاتصال بالإنترنت مطلوب', textAlign: TextAlign.center, style: QsType.title(t)),
              const SizedBox(height: 10),
              Text('QuizSpace بيحمّل بيانات الحساب والاختبارات مباشرة من السيرفر. اتصل بالإنترنت ثم جرّب تاني.', textAlign: TextAlign.center, style: QsType.small(t)),
              const SizedBox(height: 20),
              QsPrimaryButton(label: 'إعادة المحاولة', icon: Icons.refresh_rounded, onPressed: _checkConnection),
            ]),
          ),
        ),
      ),
    );
  }
}

class _AuthLoadingView extends StatelessWidget {
  const _AuthLoadingView({required this.label});

  final String label;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return Scaffold(
      backgroundColor: t.canvas,
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Image.asset('assets/quizspace-logo.webp', width: 84, height: 84),
            const SizedBox(height: 22),
            SizedBox(width: 26, height: 26, child: CircularProgressIndicator(strokeWidth: 2.5, color: t.primary)),
            const SizedBox(height: 18),
            Text(label, style: QsType.small(t)),
          ],
        ),
      ),
    );
  }
}


class _ConfigurationScreen extends StatelessWidget {
  const _ConfigurationScreen();

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(28),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Image.asset('assets/quizspace-logo.webp', width: 86, height: 86),
              const SizedBox(height: 18),
              Text('التطبيق جاهز، وينقصه إعداد الاتصال الآمن.', textAlign: TextAlign.center, style: QsType.title(context.qs)),
              const SizedBox(height: 10),
              Text('شغّل نسخة البناء مع SUPABASE_URL وSUPABASE_ANON_KEY عبر dart-define. لا تضع مفاتيح سرية داخل التطبيق.', textAlign: TextAlign.center, style: QsType.small(context.qs)),
            ],
          ),
        ),
      ),
    );
  }
}
