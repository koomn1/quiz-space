import 'package:flutter/material.dart';

import '../design/qs_effects.dart';
import '../design/qs_motion.dart';
import '../design/qs_tokens.dart';
import '../design/qs_widgets.dart';
import '../services/mobile_ai_service.dart';

class CosmoMessage {
  const CosmoMessage({required this.text, required this.fromUser});

  final String text;
  final bool fromUser;
}

/// Cosmo chat on the web tokens: petrol orb, assistant bubbles on the card
/// surface, the player's own messages in petrol, coral send button.
class CosmoScreen extends StatefulWidget {
  const CosmoScreen({super.key});

  @override
  State<CosmoScreen> createState() => _CosmoScreenState();
}

class _CosmoScreenState extends State<CosmoScreen> {
  final _inputController = TextEditingController();
  final _scrollController = ScrollController();
  final _ai = MobileAiService();
  final List<CosmoMessage> _messages = const [
    CosmoMessage(
        fromUser: false,
        text:
            'أهلًا بيك! أنا Cosmo. اسألني في سؤال دراسي أو اطلب شرحًا خطوة بخطوة.'),
  ].toList(growable: true);
  bool _sending = false;

  @override
  void dispose() {
    _inputController.dispose();
    _scrollController.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final prompt = _inputController.text.trim();
    if (prompt.isEmpty || _sending) return;
    _inputController.clear();
    setState(() {
      _messages.add(CosmoMessage(fromUser: true, text: prompt));
      _sending = true;
    });
    _scrollToEnd();
    try {
      final history = _messages
          .take(20)
          .map((message) => {
                'role': message.fromUser ? 'user' : 'model',
                'text': message.text
              })
          .toList(growable: false);
      final answer = await _ai.ask(prompt, history: history);
      if (mounted)
        setState(
            () => _messages.add(CosmoMessage(fromUser: false, text: answer)));
    } catch (error) {
      if (mounted) {
        setState(() => _messages.add(CosmoMessage(
              fromUser: false,
              text: error.toString().replaceFirst(
                  'تعذر تشغيل Cosmo الآن. حاول مرة أخرى.',
                  'Cosmo مش متاح حاليًا.'),
            )));
      }
    } finally {
      if (mounted) {
        setState(() => _sending = false);
        _scrollToEnd();
      }
    }
  }

  void _scrollToEnd() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scrollController.hasClients) {
        _scrollController.animateTo(
          _scrollController.position.maxScrollExtent,
          duration: QsMotion.route,
          curve: QsMotion.easeOutExpo,
        );
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: CosmoView(
        messages: _messages,
        sending: _sending,
        inputController: _inputController,
        scrollController: _scrollController,
        onSend: _send,
      ),
    );
  }
}

/// Pure chat view, renderable without the AI service for capture tests.
class CosmoView extends StatefulWidget {
  const CosmoView({
    super.key,
    required this.messages,
    required this.sending,
    required this.inputController,
    required this.onSend,
    this.scrollController,
  });

  final List<CosmoMessage> messages;
  final bool sending;
  final TextEditingController inputController;
  final Future<void> Function() onSend;
  final ScrollController? scrollController;

  @override
  State<CosmoView> createState() => _CosmoViewState();
}

class _CosmoViewState extends State<CosmoView> {
  String? _note;

  static const _suggestions = [
    (
      Icons.description_outlined,
      'لخّص لي ملف',
      'هات الملف وأنا أطلع لك أهم النقط.'
    ),
    (Icons.quiz_outlined, 'اختبرني', 'أسئلة قصيرة على آخر حاجة ذاكرتها.'),
    (
      Icons.lightbulb_outline_rounded,
      'اشرحلي فكرة صعبة',
      'أبسّطها لك بمثال من حياتك.'
    ),
  ];

  void _useSuggestion(String text) {
    widget.inputController.text = text;
    widget.inputController.selection =
        TextSelection.collapsed(offset: text.length);
    setState(() => _note = null);
  }

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return ColoredBox(
      color: t.canvas,
      child: Column(
        children: [
          Expanded(
            child: widget.messages.isEmpty
                ? LayoutBuilder(
                    builder: (context, constraints) => SingleChildScrollView(
                      controller: widget.scrollController,
                      child: ConstrainedBox(
                        constraints:
                            BoxConstraints(minHeight: constraints.maxHeight),
                        child: Padding(
                          padding: const EdgeInsets.fromLTRB(QsSpace.page,
                              QsSpace.lg, QsSpace.page, QsSpace.lg),
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Center(
                                child: Container(
                                  width: 56,
                                  height: 56,
                                  decoration: BoxDecoration(
                                    gradient: LinearGradient(
                                        colors: [t.primary, t.secondary]),
                                    borderRadius: BorderRadius.circular(18),
                                    boxShadow: [
                                      BoxShadow(
                                          color:
                                              t.primary.withValues(alpha: .28),
                                          blurRadius: 22,
                                          offset: const Offset(0, 10))
                                    ],
                                  ),
                                  child: Icon(Icons.auto_awesome_rounded,
                                      color: t.ivory, size: 26),
                                ),
                              ),
                              const SizedBox(height: QsSpace.md),
                              Center(
                                child: QsBlurText(
                                    text: 'أهلاً بيك',
                                    style: QsType.cardTitle(t)
                                        .copyWith(fontSize: 24)),
                              ),
                              const SizedBox(height: 6),
                              Text(
                                'إيه اللي نذاكره النهاردة؟',
                                style: QsType.small(t),
                                textAlign: TextAlign.center,
                              ),
                              const SizedBox(height: QsSpace.lg),
                              for (final s in _suggestions) ...[
                                QsSpotlightCard(
                                  onTap: () => _useSuggestion(s.$3),
                                  child: Padding(
                                    padding: const EdgeInsets.all(QsSpace.md),
                                    child: Row(
                                      children: [
                                        QsIconTile(
                                            icon: s.$1, tone: t.secondary),
                                        const SizedBox(width: QsSpace.sm),
                                        Expanded(
                                          child: Column(
                                            crossAxisAlignment:
                                                CrossAxisAlignment.start,
                                            children: [
                                              Text(s.$2,
                                                  style: QsType.cardTitle(t)
                                                      .copyWith(fontSize: 15)),
                                              const SizedBox(height: 2),
                                              Text(s.$3,
                                                  style: QsType.small(t)),
                                            ],
                                          ),
                                        ),
                                        Icon(Icons.arrow_forward_rounded,
                                            size: 18,
                                            color: t.muted),
                                      ],
                                    ),
                                  ),
                                ),
                                const SizedBox(height: QsSpace.sm),
                              ],
                            ],
                          ),
                        ),
                      ),
                    ),
                  )
                : ListView.builder(
                    controller: widget.scrollController,
                    padding: const EdgeInsets.fromLTRB(
                        QsSpace.page, QsSpace.md, QsSpace.page, QsSpace.md),
                    itemCount:
                        widget.messages.length + (widget.sending ? 1 : 0),
                    itemBuilder: (context, index) {
                      if (widget.sending && index == widget.messages.length)
                        return const _TypingBubble();
                      return QsEntrance(
                          child:
                              _MessageBubble(message: widget.messages[index]));
                    },
                  ),
          ),
          Container(
            padding: EdgeInsets.fromLTRB(QsSpace.page, QsSpace.sm, QsSpace.page,
                QsSpace.md + MediaQuery.paddingOf(context).bottom),
            decoration: BoxDecoration(
                color: t.surface,
                border: Border(top: BorderSide(color: t.border))),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Container(
                  padding: const EdgeInsets.fromLTRB(
                      QsSpace.md, QsSpace.sm, QsSpace.sm, QsSpace.sm),
                  decoration: BoxDecoration(
                    color: t.surfaceStrong,
                    borderRadius: BorderRadius.circular(22),
                    border: Border.all(
                        color: t.isDark ? t.border : const Color(0xFFCBD5E1),
                        width: t.isDark ? 1 : 1.2),
                    boxShadow: t.isDark
                        ? null
                        : [
                            BoxShadow(
                                color: const Color(0xFF0F172A)
                                    .withValues(alpha: .06),
                                blurRadius: 14,
                                offset: const Offset(0, 5)),
                          ],
                  ),
                  child: Column(
                    children: [
                      TextField(
                        controller: widget.inputController,
                        minLines: 1,
                        maxLines: 4,
                        textInputAction: TextInputAction.newline,
                        decoration: InputDecoration(
                          hintText: 'اكتب سؤالك، أو الصق ملاحظاتك هنا...',
                          filled: false,
                          border: InputBorder.none,
                          enabledBorder: InputBorder.none,
                          focusedBorder: InputBorder.none,
                          contentPadding: const EdgeInsets.symmetric(
                              horizontal: 4, vertical: 6),
                          hintStyle: QsType.small(t),
                        ),
                      ),
                      Row(
                        children: [
                          _ComposerButton(
                            icon: Icons.attach_file_rounded,
                            tooltip: 'إرفاق ملف',
                            onTap: () => setState(() => _note =
                                'الإرفاق والتفريغ الصوتي لسه مش متوصلين بالخدمة.'),
                          ),
                          const SizedBox(width: 2),
                          _ComposerButton(
                            icon: Icons.mic_none_rounded,
                            tooltip: 'إدخال صوتي',
                            onTap: () => setState(() => _note =
                                'الإرفاق والتفريغ الصوتي لسه مش متوصلين بالخدمة.'),
                          ),
                          const Spacer(),
                          _SendButton(
                              sending: widget.sending,
                              onTap: () => widget.onSend()),
                        ],
                      ),
                    ],
                  ),
                ),
                if (_note != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: Text(_note!,
                        style: QsType.micro(t), textAlign: TextAlign.center),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _ComposerButton extends StatelessWidget {
  const _ComposerButton(
      {required this.icon, required this.tooltip, required this.onTap});

  final IconData icon;
  final String tooltip;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return Tooltip(
      message: tooltip,
      child: QsPressable(
        borderRadius: 999,
        onTap: onTap,
        child: SizedBox(
          width: 40,
          height: 40,
          child: Icon(icon, size: 20, color: t.muted),
        ),
      ),
    );
  }
}

/// The one action that has to feel alive: it presses in, fills with the accent
/// and shows its work while the answer is coming.
class _SendButton extends StatefulWidget {
  const _SendButton({required this.sending, required this.onTap});

  final bool sending;
  final VoidCallback onTap;

  @override
  State<_SendButton> createState() => _SendButtonState();
}

class _SendButtonState extends State<_SendButton> {
  bool _down = false;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final enabled = !widget.sending;
    return Listener(
      onPointerDown: (_) => setState(() => _down = true),
      onPointerUp: (_) => setState(() => _down = false),
      onPointerCancel: (_) => setState(() => _down = false),
      child: GestureDetector(
        onTap: enabled ? widget.onTap : null,
        child: AnimatedScale(
          scale: _down ? .92 : 1,
          duration: const Duration(milliseconds: 120),
          curve: Curves.easeOut,
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 220),
            width: 46,
            height: 46,
            decoration: BoxDecoration(
              color: enabled ? t.coral : t.coral.withValues(alpha: .45),
              shape: BoxShape.circle,
              boxShadow: enabled
                  ? [
                      BoxShadow(
                          color: t.coral.withValues(alpha: .35),
                          blurRadius: 16,
                          offset: const Offset(0, 6))
                    ]
                  : null,
            ),
            child: widget.sending
                ? Padding(
                    padding: const EdgeInsets.all(13),
                    child: CircularProgressIndicator(
                        strokeWidth: 2.2, color: t.ivory.withValues(alpha: .9)),
                  )
                : Icon(Icons.arrow_upward_rounded,
                    color: const Color(0xFF0F172A), size: 22),
          ),
        ),
      ),
    );
  }
}

class _MessageBubble extends StatelessWidget {
  const _MessageBubble({required this.message});

  final CosmoMessage message;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final fromUser = message.fromUser;
    return Align(
      alignment: fromUser
          ? AlignmentDirectional.centerStart
          : AlignmentDirectional.centerEnd,
      child: Container(
        constraints:
            BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * 0.86),
        margin: const EdgeInsets.only(bottom: QsSpace.sm),
        padding: const EdgeInsets.symmetric(horizontal: 15, vertical: 12),
        decoration: BoxDecoration(
          color: fromUser ? t.primary : t.surface,
          borderRadius: BorderRadius.only(
            topLeft: const Radius.circular(18),
            topRight: const Radius.circular(18),
            bottomLeft: Radius.circular(fromUser ? 18 : 6),
            bottomRight: Radius.circular(fromUser ? 6 : 18),
          ),
          border: Border.all(color: fromUser ? t.primary : t.border),
        ),
        child: Text(
          message.text,
          style: QsType.body(t)
              .copyWith(color: fromUser ? t.ivory : t.text, height: 1.6),
        ),
      ),
    );
  }
}

class _TypingBubble extends StatelessWidget {
  const _TypingBubble();

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return Align(
      alignment: AlignmentDirectional.centerEnd,
      child: Container(
        margin: const EdgeInsets.only(bottom: QsSpace.sm),
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        decoration: BoxDecoration(
          color: t.surface,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: t.border),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            SizedBox(
                width: 14,
                height: 14,
                child: CircularProgressIndicator(
                    strokeWidth: 2, color: t.primary)),
            const SizedBox(width: 8),
            Text('Cosmo بيكتب…', style: QsType.micro(t)),
          ],
        ),
      ),
    );
  }
}
