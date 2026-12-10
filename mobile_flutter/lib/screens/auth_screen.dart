import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

import '../design/galaxy_backdrop.dart';
import '../design/qs_scroll_stack.dart';
import '../design/qs_splash.dart';
import '../design/qs_tokens.dart';
import '../widgets/native_fx.dart';
import 'package:google_sign_in/google_sign_in.dart';

import '../data/quizspace_repository.dart';

/// The login's own palette, one set per theme, so the same composition holds on
/// a white ground and a black one: the surface, the edge that defines the glass
/// and what the light behind it does all change, the layout never does.
@immutable
class _AuthPalette {
  const _AuthPalette({
    required this.canvas,
    required this.ink,
    required this.muted,
    required this.dim,
    required this.accent,
    required this.action,
    required this.actionInk,
    required this.glassTop,
    required this.glassBottom,
    required this.edge,
    required this.shadowAlpha,
    required this.fieldFill,
    required this.fieldEdge,
    required this.markRing,
    required this.markTail,
  });

  final Color canvas;
  final Color ink;
  final Color muted;
  final Color dim;
  final Color accent;
  final Color action;
  final Color actionInk;
  final Color glassTop;
  final Color glassBottom;
  final Color edge;
  final double shadowAlpha;
  final Color fieldFill;
  final Color fieldEdge;
  final Color markRing;
  final Color markTail;


  /// Day: an ivory sky. The field is dust rather than stars, and the fog is the
  /// page's own colour, so the same composition holds without turning the page
  /// dark on someone who keeps the app light.
  static const light = _AuthPalette(
    canvas: Color(0xFFF4F1EA),
    ink: Color(0xFF0F172A),
    muted: Color(0xFF475569),
    dim: Color(0xFF64748B),
    accent: Color(0xFF007472),
    action: Color(0xFFEE8361),
    actionInk: Color(0xFF0F172A),
    glassTop: Color(0xC7FFFFFF),
    glassBottom: Color(0x8AFFFFFF),
    edge: Color(0x331F2937),
    shadowAlpha: .10,
    fieldFill: Color(0xFFFFFFFF),
    fieldEdge: Color(0xFF94A3B8),
    markRing: Color(0xFF007472),
    markTail: Color(0xFFEE8361),
  );

  /// Night: the photograph carries the material, the scrim only keeps the type
  /// off the stone. The glass is a thin white veil, never a grey slab.
  static const dark = _AuthPalette(
    canvas: Color(0xFF031717),
    ink: Color(0xFFFCF6EE),
    muted: Color(0xFFB7CDCC),
    dim: Color(0xFF8BAEAD),
    accent: Color(0xFF2AC3BB),
    action: Color(0xFFEE8361),
    actionInk: Color(0xFF031717),
    glassTop: Color(0x24FFFFFF),
    glassBottom: Color(0x0AFFFFFF),
    edge: Color(0x33FFFFFF),
    shadowAlpha: .34,
    fieldFill: Color(0xFF072424),
    fieldEdge: Color(0x3DFFFFFF),
    markRing: Color(0xFF2AC3BB),
    markTail: Color(0xFFFCF6EE),
  );


  static _AuthPalette of(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark ? dark : light;
}

extension _AuthPaletteAccess on BuildContext {
  _AuthPalette get auth => _AuthPalette.of(this);
}

class AuthScreen extends StatefulWidget {
  const AuthScreen({super.key, required this.repository});

  final QuizSpaceRepository repository;

  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> {
  final _formKey = GlobalKey<FormState>();
  final _scroll = ScrollController();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  bool _isRegister = false;
  bool _loading = false;
  bool _googleLoading = false;
  bool _showPassword = false;
  String? _error;
  String? _success;

  @override
  void initState() {
    super.initState();
    final notice = widget.repository.takePendingAuthNotice();
    if (notice != null) {
      _emailController.text = notice.email;
      _isRegister = notice.kind == MobileAuthNoticeKind.success;
      if (notice.kind == MobileAuthNoticeKind.success) {
        _success = notice.message;
      } else {
        _error = notice.message;
      }
    }
  }

  @override
  void dispose() {
    _scroll.dispose();
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _signInWithGoogle() async {
    FocusManager.instance.primaryFocus?.unfocus();
    setState(() {
      _googleLoading = true;
      _error = null;
      _success = null;
    });
    String? nextError;
    try {
      await widget.repository.signInWithGoogle();
    } on GoogleSignInException catch (error) {
      nextError = googleSignInErrorMessage(error);
    } on FirebaseAuthException catch (error) {
      nextError = _firebaseErrorMessage(error.code, google: true);
    } catch (_) {
      nextError = 'تعذر فتح حساب Google. تأكد من وجود حساب على الهاتف وحاول مرة أخرى.';
    } finally {
      if (mounted) {
        setState(() {
          _googleLoading = false;
          _error = nextError;
        });
      }
    }
  }

  Future<void> _resetPassword() async {
    final email = _emailController.text.trim();
    if (!email.contains('@')) {
      setState(() => _error = 'اكتب بريدك الإلكتروني الأول عشان نرسل رابط الاستعادة.');
      return;
    }
    setState(() { _loading = true; _error = null; _success = null; });
    try {
      await widget.repository.sendPasswordReset(email: email);
      if (mounted) setState(() => _success = 'اتبعث رابط إعادة تعيين كلمة المرور على بريدك الإلكتروني.');
    } on FirebaseAuthException catch (error) {
      if (mounted) setState(() => _error = _firebaseErrorMessage(error.code));
    } catch (_) {
      if (mounted) setState(() => _error = 'تعذر إرسال رابط الاستعادة. حاول مرة أخرى.');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    FocusManager.instance.primaryFocus?.unfocus();
    setState(() {
      _loading = true;
      _error = null;
      _success = null;
    });

    String? nextError;
    String? nextSuccess;
    try {
      if (_isRegister) {
        await widget.repository.signUp(
          email: _emailController.text,
          password: _passwordController.text,
        );
        nextSuccess = 'تم إرسال رسالة تأكيدية للحساب. من فضلك افتح بريدك الإلكتروني واستكشف الرسالة، ثم ارجع وسجّل الدخول.';
      } else {
        await widget.repository.signIn(
          email: _emailController.text,
          password: _passwordController.text,
        );
      }
    } on FirebaseAuthException catch (error) {
      nextError = _firebaseErrorMessage(error.code, register: _isRegister);
    } catch (_) {
      nextError = 'حصلت مشكلة مؤقتة في الاتصال. حاول مرة أخرى.';
    } finally {
      if (mounted) {
        setState(() {
          _loading = false;
          _error = nextError;
          _success = nextSuccess;
        });
      }
    }
  }

  void _toggleMode() {
    if (_loading || _googleLoading) return;
    setState(() {
      _isRegister = !_isRegister;
      _error = null;
      _success = null;
    });
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    // Resolved here, above the fields' own theme, so the card's own chrome
    // never takes the colour of the theme forced on the inputs.
    final page = _AuthPalette.of(context);
    final busy = _loading || _googleLoading;
    // The keyboard takes real estate from the form, not from the photograph:
    // the page keeps its full height behind the keyboard and the scroll view
    // shrinks to what is left, so a focused field is never under the keys.
    final keyboard = MediaQuery.viewInsetsOf(context).bottom;
    // With the keys up there is no room for the mark and the greeting: the card
    // takes the space that is left so the sign-in button stays on screen.
    final compact = keyboard > 0;

    return Scaffold(
      resizeToAvoidBottomInset: false,
      backgroundColor: page.canvas,
      body: Stack(
        fit: StackFit.expand,
        children: [
          // A sparse star field with fog at the top and the bottom, so the stars
          // thin out instead of ending on an edge. Drawn, not photographed: it
          // costs no asset and stays sharp at any size.
          GalaxyBackdrop(
            fogColor: page.canvas,
            starColor: page.ink,
            sparkColor: page.accent,
            animate: !compact,
          ),
          // One veil, only as strong as the card needs to keep its contrast.
          DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [page.canvas.withValues(alpha: .30), page.canvas.withValues(alpha: .06), page.canvas.withValues(alpha: .38)],
                stops: const [0, .45, 1],
              ),
            ),
          ),
          Padding(
            padding: EdgeInsets.only(bottom: keyboard),
            child: SafeArea(
              child: Directionality(
                textDirection: TextDirection.rtl,
                child: CustomScrollView(
                  controller: _scroll,
                  slivers: [
                    SliverToBoxAdapter(
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(22, 24, 22, 0),
                        child: Center(
                          child: ConstrainedBox(
                            constraints: const BoxConstraints(maxWidth: 430),
                            child: Column(
                              children: [
                          if (!compact) ...[
                            _BrandHeader(isRegister: _isRegister),
                            const SizedBox(height: 26),
                          ] else
                            const SizedBox(height: 6),
                          _GlassCard(
                            child: Column(
                              children: [
                                _ModeSwitcher(isRegister: _isRegister, enabled: !busy, onChanged: (_) => _toggleMode()),
                                const SizedBox(height: 20),
                                Theme(
                                  data: Theme.of(context).brightness == Brightness.dark
                                      ? QsTheme.dark().copyWith(
                                          inputDecorationTheme: QsTheme.dark().inputDecorationTheme.copyWith(
                                            fillColor: page.fieldFill,
                                            enabledBorder: OutlineInputBorder(
                                              borderRadius: BorderRadius.circular(QsRadius.field),
                                              borderSide: BorderSide(color: page.fieldEdge, width: 1.2),
                                            ),
                                            border: OutlineInputBorder(
                                              borderRadius: BorderRadius.circular(QsRadius.field),
                                              borderSide: BorderSide(color: page.fieldEdge, width: 1.2),
                                            ),
                                          ),
                                        )
                                      : QsTheme.light().copyWith(
                                          inputDecorationTheme: QsTheme.light().inputDecorationTheme.copyWith(
                                            fillColor: page.fieldFill,
                                            enabledBorder: OutlineInputBorder(
                                              borderRadius: BorderRadius.circular(QsRadius.field),
                                              borderSide: BorderSide(color: page.fieldEdge, width: 1.2),
                                            ),
                                            border: OutlineInputBorder(
                                              borderRadius: BorderRadius.circular(QsRadius.field),
                                              borderSide: BorderSide(color: page.fieldEdge, width: 1.2),
                                            ),
                                          ),
                                        ),
                                  child: Form(
                                    key: _formKey,
                                    child: AutofillGroup(
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.stretch,
                                        children: [
                                          _FieldLabel(text: 'البريد الإلكتروني', icon: Icons.alternate_email_rounded, color: page.ink),
                                          const SizedBox(height: 8),
                                          TextFormField(
                                            controller: _emailController,
                                            keyboardType: TextInputType.emailAddress,
                                            textDirection: TextDirection.ltr,
                                            textInputAction: TextInputAction.next,
                                            autofillHints: const [AutofillHints.email],
                                            enabled: !busy,
                                            decoration: const InputDecoration(hintText: 'name@example.com'),
                                            validator: (value) {
                                              final email = value?.trim() ?? '';
                                              return email.contains('@') && email.contains('.') ? null : 'اكتب بريدًا إلكترونيًا صحيحًا';
                                            },
                                          ),
                                          const SizedBox(height: 17),
                                          _FieldLabel(text: 'كلمة المرور', icon: Icons.lock_outline_rounded, color: page.ink),
                                          const SizedBox(height: 8),
                                          TextFormField(
                                            controller: _passwordController,
                                            obscureText: !_showPassword,
                                            textInputAction: TextInputAction.done,
                                            autofillHints: const [AutofillHints.password],
                                            enabled: !busy,
                                            decoration: InputDecoration(
                                              hintText: _isRegister ? '6 أحرف على الأقل' : 'اكتب كلمة المرور',
                                              suffixIcon: IconButton(
                                                tooltip: _showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور',
                                                onPressed: busy ? null : () => setState(() => _showPassword = !_showPassword),
                                                icon: Icon(_showPassword ? Icons.visibility_off_outlined : Icons.visibility_outlined),
                                              ),
                                            ),
                                            validator: (value) => value == null || value.length < 6 ? 'كلمة المرور يجب أن تكون 6 أحرف على الأقل' : null,
                                            onFieldSubmitted: (_) => _submit(),
                                          ),
                                          if (!_isRegister)
                                            Align(alignment: AlignmentDirectional.centerStart, child: TextButton(onPressed: busy ? null : _resetPassword, child: const Text('نسيت كلمة المرور؟'))),
                                          if (_error != null) ...[
                                            const SizedBox(height: 16),
                                            _MessageBanner(text: _error!, color: colors.error, icon: Icons.error_outline_rounded),
                                          ],
                                          if (_success != null) ...[
                                            const SizedBox(height: 16),
                                            _MessageBanner(text: _success!, color: const Color(0xFF5EEAD4), icon: Icons.mark_email_read_outlined),
                                          ],
                                          const SizedBox(height: 22),
                                          SizedBox(
                                            height: 56,
                                            child: NativePressable(
                                              child: FilledButton(
                                                onPressed: busy ? null : _submit,
                                                style: FilledButton.styleFrom(
                                                  backgroundColor: page.action,
                                                  foregroundColor: page.actionInk,
                                                  disabledBackgroundColor: page.action.withValues(alpha: 0.4),
                                                  shape: const StadiumBorder(),
                                                ),
                                                child: AnimatedSwitcher(
                                                  duration: const Duration(milliseconds: 180),
                                                  child: _loading
                                                      ? const SizedBox(key: ValueKey('loading'), height: 22, child: NativeLoadingDots(size: 6, color: Color(0xFF211338)))
                                                      : Row(key: const ValueKey('label'), mainAxisAlignment: MainAxisAlignment.center, children: [Text(_isRegister ? 'إنشاء حساب' : 'تسجيل الدخول', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)), const SizedBox(width: 10), const Icon(Icons.arrow_back_rounded)]),
                                                ),
                                              ),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                                ),
                                const SizedBox(height: 18),
                                _OrDivider(color: page.muted.withValues(alpha: 0.3)),
                                const SizedBox(height: 18),
                                SizedBox(
                                  height: 54,
                                  child: OutlinedButton(
                                    onPressed: busy ? null : _signInWithGoogle,
                                    style: OutlinedButton.styleFrom(
                                      foregroundColor: page.ink,
                                      backgroundColor: page.fieldFill.withValues(alpha: page.fieldFill.a * .55),
                                      side: BorderSide(color: page.fieldEdge),
                                      shape: const StadiumBorder(),
                                    ),
                                    child: _googleLoading
                                        ? const SizedBox(height: 22, child: NativeLoadingDots(size: 6, color: Colors.white))
                                        : Row(mainAxisAlignment: MainAxisAlignment.center, children: [_GoogleMark(), const SizedBox(width: 10), Text('المتابعة باستخدام Google', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: page.ink))]),
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 18),
                          Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              Icon(Icons.shield_outlined, size: 16, color: page.dim),
                              const SizedBox(width: 7),
                              Text('تسجيل آمن بدون مفاتيح إدارية داخل التطبيق', style: TextStyle(color: page.dim, fontSize: 12)),
                            ],
                          ),
                        ],
                            ),
                          ),
                        ),
                      ),
                    ),
                    if (!compact) ...[
                      SliverToBoxAdapter(
                        child: Padding(
                          padding: const EdgeInsets.fromLTRB(22, 34, 22, 16),
                          child: Center(
                            child: ConstrainedBox(
                              constraints: const BoxConstraints(maxWidth: 430),
                              child: _FeatureIntro(page: page),
                            ),
                          ),
                        ),
                      ),
                      SliverToBoxAdapter(
                        child: ScrollStack(
                          controller: _scroll,
                          cards: _featureCards(page),
                          cardExtent: 150,
                        ),
                      ),
                      const SliverToBoxAdapter(child: SizedBox(height: 34)),
                    ],
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// The glass. One clean edge all the way round, a real blur behind it so the
/// paper or the stone shows through, and a shadow that sits under the card
/// rather than ringing it.
class _GlassCard extends StatelessWidget {
  const _GlassCard({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final page = context.auth;
    final radius = BorderRadius.circular(26);
    return Container(
      decoration: BoxDecoration(
        borderRadius: radius,
        border: Border.all(color: page.edge),
        boxShadow: [
          BoxShadow(color: Colors.black.withValues(alpha: page.shadowAlpha), blurRadius: 28, offset: const Offset(0, 14)),
        ],
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(25),
        child: DecoratedBox(
          decoration: BoxDecoration(
            gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [page.glassTop, page.glassBottom]),
          ),
          child: Padding(padding: const EdgeInsets.fromLTRB(18, 16, 18, 18), child: child),
        ),
      ),
    );
  }
}

class _BrandHeader extends StatelessWidget {
  const _BrandHeader({required this.isRegister});

  final bool isRegister;

  @override
  Widget build(BuildContext context) {
    final page = context.auth;
    return Column(
      children: [
        // The mark sits on the page itself: no disc, no tile, no badge.
        QsMark(size: 92, ring: page.markRing, accent: page.action, tail: page.markTail),
        const SizedBox(height: 14),
        Text('Quiz Space', style: TextStyle(fontSize: 36, fontWeight: FontWeight.w900, color: page.ink, letterSpacing: 0.4, height: 1.1)),
        const SizedBox(height: 10),
        Text(
          isRegister ? 'مكانك تبدأ رحلة تعلّم مختلفة' : 'أهلاً بعودتك إلى مساحة التعلّم',
          textAlign: TextAlign.center,
          style: TextStyle(color: page.muted, fontSize: 15, height: 1.5),
        ),
      ],
    );
  }
}

class _ModeSwitcher extends StatelessWidget {
  const _ModeSwitcher({required this.isRegister, required this.enabled, required this.onChanged});

  final bool isRegister;
  final bool enabled;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    final page = context.auth;
    return Container(
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(999),
        color: page.fieldFill.withValues(alpha: .55),
        border: Border.all(color: page.edge.withValues(alpha: .8)),
      ),
      child: Row(
        children: [
          Expanded(
            child: _ModeTab(label: 'تسجيل الدخول', selected: !isRegister, enabled: enabled, onTap: () => onChanged(false)),
          ),
          Expanded(
            child: _ModeTab(label: 'حساب جديد', selected: isRegister, enabled: enabled, onTap: () => onChanged(true)),
          ),
        ],
      ),
    );
  }
}

class _ModeTab extends StatelessWidget {
  const _ModeTab({required this.label, required this.selected, required this.enabled, required this.onTap});

  final String label;
  final bool selected;
  final bool enabled;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final page = context.auth;
    return Semantics(
      button: true,
      selected: selected,
      label: label,
      child: GestureDetector(
        onTap: enabled ? onTap : null,
        behavior: HitTestBehavior.opaque,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 220),
          curve: Curves.easeOut,
          padding: const EdgeInsets.symmetric(vertical: 11, horizontal: 10),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(999),
            color: selected ? page.action : Colors.transparent,
            boxShadow: selected ? [BoxShadow(color: page.action.withValues(alpha: .28), blurRadius: 14, offset: const Offset(0, 6))] : null,
          ),
          child: Center(
            child: Text(
              label,
              style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w800, color: selected ? page.actionInk : page.muted),
            ),
          ),
        ),
      ),
    );
  }
}

class _FieldLabel extends StatelessWidget {
  const _FieldLabel({required this.text, required this.icon, required this.color});

  final String text;
  final IconData icon;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Row(children: [Icon(icon, size: 17, color: context.auth.accent), SizedBox(width: 7), Text(text, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: context.auth.ink))]);
  }
}

class _OrDivider extends StatelessWidget {
  const _OrDivider({required this.color});

  final Color color;

  @override
  Widget build(BuildContext context) {
    return Row(children: [Expanded(child: Divider(color: color)), Padding(padding: EdgeInsets.symmetric(horizontal: 12), child: Text('أو', style: TextStyle(color: context.auth.muted, fontWeight: FontWeight.w700))), Expanded(child: Divider(color: color))]);
  }
}

class _GoogleMark extends StatelessWidget {
  const _GoogleMark();

  @override
  Widget build(BuildContext context) {
    return const Text('G', style: TextStyle(color: Color(0xFF4285F4), fontSize: 23, fontWeight: FontWeight.w900));
  }
}

class _MessageBanner extends StatelessWidget {
  const _MessageBanner({required this.text, required this.color, required this.icon});

  final String text;
  final Color color;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 12),
      decoration: BoxDecoration(color: color.withValues(alpha: 0.11), borderRadius: BorderRadius.circular(15), border: Border.all(color: color.withValues(alpha: 0.34))),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [Icon(icon, color: color, size: 19), const SizedBox(width: 9), Expanded(child: Text(text, style: TextStyle(color: color, height: 1.4, fontSize: 13)))]),
    );
  }
}

String googleSignInErrorMessage(GoogleSignInException error) {
  switch (error.code) {
    case GoogleSignInExceptionCode.canceled:
      return '';
    case GoogleSignInExceptionCode.clientConfigurationError:
      return 'إعداد Google للتطبيق غير مكتمل. نزّل النسخة الأخيرة بعد ضبط شهادة Android وجرّب مرة أخرى.';
    case GoogleSignInExceptionCode.providerConfigurationError:
      return 'خدمة Google غير متاحة على الجهاز حاليًا. تأكد من تحديث Google Play services ثم حاول مرة أخرى.';
    case GoogleSignInExceptionCode.uiUnavailable:
      return 'تعذر فتح اختيار حساب Google الآن. اقفل أي نافذة تسجيل مفتوحة وحاول مرة أخرى.';
    case GoogleSignInExceptionCode.interrupted:
      return '';
    case GoogleSignInExceptionCode.userMismatch:
      return 'اختار حساب Google آخر أو سجّل خروجًا من الحساب الحالي ثم حاول مرة أخرى.';
    case GoogleSignInExceptionCode.unknownError:
      return 'تعذر تسجيل الدخول بحساب Google. تأكد من اتصال الإنترنت وحاول مرة أخرى.';
  }
}

String _firebaseErrorMessage(String code, {bool register = false, bool google = false}) {
  if (code == 'email-not-verified') return 'الحساب غير مؤكّد. افتح رسالة التأكيد في بريدك ثم جرّب تسجيل الدخول.';
  if (code == 'user-disabled') return 'الحساب متوقف حاليًا. تواصل مع الدعم.';
  if (code == 'email-already-in-use') return 'البريد مسجّل بالفعل. بدّل إلى تسجيل الدخول.';
  if (code == 'invalid-credential' || code == 'wrong-password' || code == 'user-not-found') return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
  if (code == 'weak-password') return 'اختَر كلمة مرور أقوى من 6 أحرف.';
  if (code == 'invalid-email') return 'اكتب بريدًا إلكترونيًا صحيحًا.';
  if (code == 'network-request-failed') return 'مفيش اتصال بالإنترنت. راجع الشبكة وحاول مرة أخرى.';
  if (code == 'missing-google-id-token') return 'Google ما رجّعش رمز التحقق. حدّث التطبيق وحاول مرة أخرى.';
  if (code == 'account-exists-with-different-credential') return 'البريد ده مرتبط بطريقة دخول أخرى. استخدم البريد وكلمة المرور أو اربط Google من نفس الحساب.';
  if (google) return 'تعذر تسجيل الدخول بحساب Google. تأكد من إعداد Firebase وحاول مرة أخرى.';
  return register ? 'تعذر إنشاء الحساب الآن. راجع البيانات وحاول مرة أخرى.' : 'تعذر تسجيل الدخول الآن. راجع البيانات وحاول مرة أخرى.';
}

/// The heading over the stack. One line and one sentence: no eyebrow label, no
/// pill, nothing that decorates a heading instead of saying something.
class _FeatureIntro extends StatelessWidget {
  const _FeatureIntro({required this.page});

  final _AuthPalette page;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('إيه اللي في Quiz Space؟', style: TextStyle(fontSize: 23, fontWeight: FontWeight.w900, color: page.ink, height: 1.2)),
        const SizedBox(height: 7),
        Text('ثلاثة أشياء بتفرق في المذاكرة.', style: TextStyle(fontSize: 13.5, height: 1.5, color: page.muted)),
      ],
    );
  }
}

/// The stack's cards, each with an illustration drawn from the mark itself: the
/// same ring, the same tail, arranged three ways. No stock pictures, and nothing
/// to download.
List<Widget> _featureCards(_AuthPalette page) => <Widget>[
  _FeatureCard(
    page: page,
    variant: 0,
    title: 'اعرف نتيجتك على طول',
    body: 'تختار إجابتك وتعرف صح ولا غلط في نفس اللحظة، والإجابة بتتحفظ.',
  ),
  _FeatureCard(
    page: page,
    variant: 1,
    title: 'بنك أسئلة جاهز',
    body: 'آلاف الأسئلة في كل المواد، واختبارات تقدر تحلّها في أي وقت.',
  ),
  _FeatureCard(
    page: page,
    variant: 2,
    title: 'تعلّم مع أصحابك',
    body: 'لوحة صدارة وتحديات، والنقاط بتتحوّل مكافآت.',
  ),
];

class _FeatureCard extends StatelessWidget {
  const _FeatureCard({required this.page, required this.variant, required this.title, required this.body});

  final _AuthPalette page;
  final int variant;
  final String title;
  final String body;

  @override
  Widget build(BuildContext context) {
    return Container(
      height: 150,
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(26),
        border: Border.all(color: page.edge),
        gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [page.glassTop, page.glassBottom]),
        boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: page.shadowAlpha * .8), blurRadius: 22, offset: const Offset(0, 12))],
      ),
      child: Row(
        children: [
          _MarkArt(page: page, variant: variant),
          const SizedBox(width: 16),
          Expanded(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: TextStyle(fontSize: 16.5, fontWeight: FontWeight.w900, color: page.ink, height: 1.25)),
                const SizedBox(height: 7),
                Text(body, style: TextStyle(fontSize: 12.8, height: 1.55, color: page.muted)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// The mark with a little sky around it: a soft glow, and a few stars placed by
/// hand. Three variants, so the three cards are related without being identical.
class _MarkArt extends StatelessWidget {
  const _MarkArt({required this.page, required this.variant});

  final _AuthPalette page;
  final int variant;

  static const _stars = <int, List<Offset>>{
    0: [Offset(.16, .22), Offset(.82, .34), Offset(.62, .88)],
    1: [Offset(.12, .68), Offset(.86, .16), Offset(.52, .06)],
    2: [Offset(.20, .12), Offset(.88, .62), Offset(.40, .94)],
  };

  @override
  Widget build(BuildContext context) {
    final stars = _stars[variant] ?? const <Offset>[];
    final glow = variant == 1 ? page.action : page.accent;
    return SizedBox(
      width: 96,
      height: 96,
      child: Stack(
        alignment: Alignment.center,
        children: [
          Container(
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              gradient: RadialGradient(colors: [glow.withValues(alpha: .22), glow.withValues(alpha: 0)]),
            ),
          ),
          QsMark(size: 62, ring: page.markRing, accent: page.action, tail: page.markTail),
          for (var i = 0; i < stars.length; i++)
            Positioned(
              left: stars[i].dx * 96,
              top: stars[i].dy * 96,
              child: Container(
                width: i == 0 ? 3.2 : 2.2,
                height: i == 0 ? 3.2 : 2.2,
                decoration: BoxDecoration(shape: BoxShape.circle, color: (i == 0 ? page.action : page.ink).withValues(alpha: .9)),
              ),
            ),
        ],
      ),
    );
  }
}
