import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

import '../design/galaxy_backdrop.dart';
import '../design/qs_splash.dart';
import '../design/qs_tokens.dart';
import '../design/theme_pref.dart';
import '../widgets/native_fx.dart';
import 'package:google_sign_in/google_sign_in.dart';

import '../data/quizspace_repository.dart';

/// The login's own palette, one set per theme, so the same composition holds on
/// a white ground and a black one: the panel, the edge that defines it and the
/// fog under it all change, the layout never does.
@immutable
class _AuthPalette {
  const _AuthPalette({
    required this.canvas,
    required this.fogBottom,
    required this.ink,
    required this.muted,
    required this.dim,
    required this.accent,
    required this.action,
    required this.actionInk,
    required this.panelFill,
    required this.edge,
    required this.shadowAlpha,
    required this.fieldFill,
    required this.fieldEdge,
    required this.markRing,
    required this.markTail,
  });

  final Color canvas;

  /// The fog thickens into this at the bottom of the page. A few points away
  /// from [canvas] on purpose: haze, not a second surface.
  final Color fogBottom;
  final Color ink;
  final Color muted;
  final Color dim;
  final Color accent;
  final Color action;
  final Color actionInk;

  /// The panel the form sits on. Lifted off the fog, never a second page.
  final Color panelFill;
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
    fogBottom: Color(0xFFFCF9F2),
    ink: Color(0xFF0F172A),
    muted: Color(0xFF475569),
    dim: Color(0xFF64748B),
    accent: Color(0xFF007472),
    action: Color(0xFFEE8361),
    actionInk: Color(0xFF0F172A),
    panelFill: Color(0xFFFFFFFF),
    edge: Color(0x1F1F2937),
    shadowAlpha: .055,
    fieldFill: Color(0xFFF5F2EB),
    fieldEdge: Color(0xFFA9B4C1),
    markRing: Color(0xFF007472),
    markTail: Color(0xFFEE8361),
  );

  /// Night: the field carries the material, the panel only keeps the type off
  /// it. Never a grey slab.
  static const dark = _AuthPalette(
    canvas: Color(0xFF031717),
    fogBottom: Color(0xFF062120),
    ink: Color(0xFFFCF6EE),
    muted: Color(0xFFB7CDCC),
    dim: Color(0xFF8BAEAD),
    accent: Color(0xFF2AC3BB),
    action: Color(0xFFEE8361),
    actionInk: Color(0xFF031717),
    panelFill: Color(0xFF0A2A29),
    edge: Color(0x2EFFFFFF),
    shadowAlpha: .34,
    fieldFill: Color(0xFF031717),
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
    // Resolved here, above the fields' own theme, so the panel's chrome never
    // takes the colour of the theme forced on the inputs.
    final page = _AuthPalette.of(context);
    final busy = _loading || _googleLoading;
    // With the keys up there is no room for the mark and the greeting: the
    // header keeps only the mark and the form takes the space that is left.
    final compact = MediaQuery.viewInsetsOf(context).bottom > 0;

    return Scaffold(
      backgroundColor: page.canvas,
      body: Directionality(
        textDirection: TextDirection.rtl,
        child: Column(
          children: [
            // The galaxy belongs to the header, and only to the header. Its
            // fog reaches solid page colour at its own bottom edge, which is
            // the top edge of the panel below it, so there is no cut line.
            Stack(
              clipBehavior: Clip.none,
              children: [
                Positioned.fill(
                  child: GalaxyBackdrop(
                    fogColor: page.canvas,
                    starColor: page.ink,
                    sparkColor: page.accent,
                    starCount: compact ? 40 : 90,
                    midFog: .34,
                    animate: !compact,
                  ),
                ),
                SafeArea(
                  bottom: false,
                  child: Padding(
                    padding: EdgeInsets.fromLTRB(22, compact ? 10 : 20, 22, 0),
                    child: _Header(isRegister: _isRegister, page: page, compact: compact),
                  ),
                ),
                PositionedDirectional(
                  top: 0,
                  end: 0,
                  child: SafeArea(
                    bottom: false,
                    child: Padding(
                      padding: const EdgeInsetsDirectional.only(top: 10, end: 16),
                      child: _ThemeToggle(page: page),
                    ),
                  ),
                ),
              ],
            ),
            // Everything under the panel sits in fog, never on the field.
            Expanded(
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [page.canvas, page.fogBottom],
                  ),
                ),
                child: SingleChildScrollView(
                  padding: const EdgeInsets.fromLTRB(22, 18, 22, 22),
                  child: Center(
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 430),
                      child: Column(
                        children: [
                          _Panel(
                            child: Column(
                              children: [
                                _ModeSwitcher(isRegister: _isRegister, enabled: !busy, onChanged: (_) => _toggleMode()),
                                const SizedBox(height: 18),
                                _form(context, page, busy, colors),
                                const SizedBox(height: 20),
                                _submitButton(page, busy),
                                const SizedBox(height: 4),
                                _SwitchLine(isRegister: _isRegister, enabled: !busy, onTap: _toggleMode, page: page),
                              ],
                            ),
                          ),
                          const SizedBox(height: 22),
                          _OrDivider(color: page.muted.withValues(alpha: 0.3)),
                          const SizedBox(height: 18),
                          _googleButton(page, busy),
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
            ),
          ],
        ),
      ),
    );
  }

  Widget _form(BuildContext context, _AuthPalette page, bool busy, ColorScheme colors) {
    final fieldTheme = Theme.of(context).brightness == Brightness.dark ? QsTheme.dark() : QsTheme.light();
    return Theme(
      data: fieldTheme.copyWith(
        inputDecorationTheme: fieldTheme.inputDecorationTheme.copyWith(
          fillColor: page.fieldFill,
          suffixIconColor: page.ink.withValues(alpha: .75),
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
              const SizedBox(height: 16),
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
                    // The colour is stated here rather than inherited: the
                    // toggle must read the same on both tabs and in both
                    // themes, whatever the theme resolution order.
                    icon: Icon(
                      _showPassword ? Icons.visibility_off_outlined : Icons.visibility_outlined,
                      color: page.ink.withValues(alpha: .8),
                    ),
                  ),
                ),
                validator: (value) => value == null || value.length < 6 ? 'كلمة المرور يجب أن تكون 6 أحرف على الأقل' : null,
                onFieldSubmitted: (_) => _submit(),
              ),
              if (!_isRegister)
                Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: TextButton(
                    onPressed: busy ? null : _resetPassword,
                    style: TextButton.styleFrom(foregroundColor: page.accent, padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 6)),
                    child: const Text('نسيت كلمة المرور؟', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                  ),
                ),
              if (_error != null) ...[
                const SizedBox(height: 12),
                _MessageBanner(text: _error!, color: colors.error, icon: Icons.error_outline_rounded),
              ],
              if (_success != null) ...[
                const SizedBox(height: 12),
                _MessageBanner(text: _success!, color: const Color(0xFF5EEAD4), icon: Icons.mark_email_read_outlined),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _submitButton(_AuthPalette page, bool busy) {
    return SizedBox(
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
                : Row(
                    key: const ValueKey('label'),
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text(_isRegister ? 'إنشاء حساب' : 'تسجيل الدخول', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                      const SizedBox(width: 10),
                      const Icon(Icons.arrow_forward_rounded),
                    ],
                  ),
          ),
        ),
      ),
    );
  }

  Widget _googleButton(_AuthPalette page, bool busy) {
    return SizedBox(
      height: 54,
      child: OutlinedButton(
        onPressed: busy ? null : _signInWithGoogle,
        style: OutlinedButton.styleFrom(
          foregroundColor: page.ink,
          backgroundColor: page.panelFill,
          side: BorderSide(color: page.fieldEdge),
          shape: const StadiumBorder(),
        ),
        child: _googleLoading
            ? const SizedBox(height: 22, child: NativeLoadingDots(size: 6, color: Colors.white))
            : Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  _GoogleMark(),
                  const SizedBox(width: 10),
                  Text('المتابعة باستخدام Google', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: page.ink)),
                ],
              ),
      ),
    );
  }
}

/// The top of the page, and the only part of it that carries the field: the
/// mark, the promise, and one line about what the app is.
class _Header extends StatelessWidget {
  const _Header({required this.isRegister, required this.page, required this.compact});

  final bool isRegister;
  final _AuthPalette page;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    // The haze only earns its place on the dark field. On the cream page it
    // reads as a pale smudge around the mark instead of light behind it, so
    // light keeps a clean field and the mark alone.
    final haze = Theme.of(context).brightness == Brightness.dark;
    return Column(
      children: [
        // The mark sits on the page itself: no disc, no tile, no badge. Behind
        // it, the same soft brand haze the site's hero carries, so the app's
        // header reads as the same field as the site rather than a dimmer one.
        SizedBox(
          width: compact ? 44 : 78,
          height: compact ? 44 : 78,
          child: Stack(
            clipBehavior: Clip.none,
            alignment: Alignment.center,
            children: [
              if (haze)
                IgnorePointer(
                  child: Container(
                    width: compact ? 44 : 260,
                    height: compact ? 44 : 260,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      gradient: RadialGradient(
                        colors: [
                          page.accent.withValues(alpha: .12),
                          page.action.withValues(alpha: .07),
                          page.accent.withValues(alpha: 0),
                        ],
                        stops: const [0, .45, 1],
                      ),
                    ),
                  ),
                ),
              QsMark(size: compact ? 44 : 78, ring: page.markRing, accent: page.action, tail: page.markTail),
            ],
          ),
        ),
        if (!compact) ...[
          const SizedBox(height: 10),
          Text('Quiz Space', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: page.muted, letterSpacing: 1.2)),
          const SizedBox(height: 12),
          Text(
            'ابدأ رحلة تعلّم جديدة',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 24, fontWeight: FontWeight.w900, color: page.ink, height: 1.25),
          ),
          const SizedBox(height: 8),
          Text(
            'اختبارات وألعاب تعليمية بالعربية، تصمّمها وتشاركها في دقائق.',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 13.5, color: page.muted, height: 1.5),
          ),
        ],
      ],
    );
  }
}

/// The sun and moon the web carries in its header: one tap swaps the theme for
/// the whole app, and the choice is remembered on the device.
class _ThemeToggle extends StatelessWidget {
  const _ThemeToggle({required this.page});

  final _AuthPalette page;

  @override
  Widget build(BuildContext context) {
    final pref = ThemeScope.maybeOf(context);
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Semantics(
      button: true,
      label: dark ? 'التبديل إلى الوضع الفاتح' : 'التبديل إلى الوضع الداكن',
      child: GestureDetector(
        onTap: pref == null ? null : () => pref.toggle(),
        behavior: HitTestBehavior.opaque,
        child: Container(
          width: 42,
          height: 42,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: page.panelFill.withValues(alpha: .72),
            border: Border.all(color: page.edge),
          ),
          child: Center(
            child: AnimatedSwitcher(
              duration: const Duration(milliseconds: 220),
              // The site swaps the same way: a sun once the page is dark, a
              // moon while it is light.
              child: Icon(
                dark ? Icons.light_mode_rounded : Icons.dark_mode_rounded,
                key: ValueKey<bool>(dark),
                size: 20,
                color: dark ? const Color(0xFFF5A524) : page.accent,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// The panel the form sits on: one clean edge, a shadow underneath rather than
/// a ring around it.
class _Panel extends StatelessWidget {
  const _Panel({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final page = context.auth;
    return Container(
      padding: const EdgeInsets.fromLTRB(18, 16, 18, 12),
      decoration: BoxDecoration(
        color: page.panelFill,
        borderRadius: BorderRadius.circular(26),
        border: Border.all(color: page.edge),
        boxShadow: [
          BoxShadow(color: Colors.black.withValues(alpha: page.shadowAlpha), blurRadius: 24, offset: const Offset(0, 8)),
        ],
      ),
      child: child,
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
        color: page.fieldFill,
        border: Border.all(color: page.edge),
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

/// The line under the button that swaps the tab, so the switch is where the
/// thumb already is and not only at the top of the panel.
class _SwitchLine extends StatelessWidget {
  const _SwitchLine({required this.isRegister, required this.enabled, required this.onTap, required this.page});

  final bool isRegister;
  final bool enabled;
  final VoidCallback onTap;
  final _AuthPalette page;

  @override
  Widget build(BuildContext context) {
    return TextButton(
      onPressed: enabled ? onTap : null,
      style: TextButton.styleFrom(
        foregroundColor: page.accent,
        padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 6),
      ),
      child: Text.rich(
        TextSpan(
          children: [
            TextSpan(text: isRegister ? 'لدي حساب بالفعل؟ ' : 'ليس لديك حساب؟ ', style: TextStyle(color: page.muted, fontSize: 13, fontWeight: FontWeight.w600)),
            TextSpan(text: isRegister ? 'سجّل الدخول' : 'أنشئ حساباً', style: TextStyle(color: page.accent, fontSize: 13, fontWeight: FontWeight.w800)),
          ],
        ),
        textAlign: TextAlign.center,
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
