import 'package:flutter/material.dart';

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
    CosmoMessage(fromUser: false, text: 'أهلًا بيك! أنا Cosmo. اسألني في سؤال دراسي أو اطلب شرحًا خطوة بخطوة.'),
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
      final history = _messages.take(20).map((message) => {'role': message.fromUser ? 'user' : 'model', 'text': message.text}).toList(growable: false);
      final answer = await _ai.ask(prompt, history: history);
      if (mounted) setState(() => _messages.add(CosmoMessage(fromUser: false, text: answer)));
    } catch (error) {
      if (mounted) {
        setState(() => _messages.add(CosmoMessage(
              fromUser: false,
              text: error.toString().replaceFirst('تعذر تشغيل Cosmo الآن. حاول مرة أخرى.', 'Cosmo مش متاح حاليًا.'),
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
class CosmoView extends StatelessWidget {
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
  Widget build(BuildContext context) {
    final t = context.qs;
    return ColoredBox(
      color: t.canvas,
      child: Column(
        children: [
          Container(
            padding: const EdgeInsets.fromLTRB(QsSpace.page, QsSpace.md, QsSpace.page, QsSpace.md),
            decoration: BoxDecoration(color: t.surface, border: Border(bottom: BorderSide(color: t.border))),
            child: Row(
              children: [
                Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(
                    gradient: LinearGradient(colors: [t.primary, t.secondary]),
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: Icon(Icons.auto_awesome_rounded, color: t.ivory, size: 22),
                ),
                const SizedBox(width: QsSpace.sm),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Cosmo', style: QsType.cardTitle(t).copyWith(fontSize: 18)),
                      Text('مساعدك التعليمي', style: QsType.micro(t)),
                    ],
                  ),
                ),
                QsPill(label: 'AI', icon: Icons.bolt_rounded, tone: QsPillTone.teal),
              ],
            ),
          ),
          Expanded(
            child: ListView.builder(
              controller: scrollController,
              padding: const EdgeInsets.fromLTRB(QsSpace.page, QsSpace.md, QsSpace.page, QsSpace.md),
              itemCount: messages.length + (sending ? 1 : 0),
              itemBuilder: (context, index) {
                if (sending && index == messages.length) return const _TypingBubble();
                return QsEntrance(child: _MessageBubble(message: messages[index]));
              },
            ),
          ),
          Container(
            padding: EdgeInsets.fromLTRB(QsSpace.page, QsSpace.sm, QsSpace.page, QsSpace.md + MediaQuery.paddingOf(context).bottom),
            decoration: BoxDecoration(color: t.surface, border: Border(top: BorderSide(color: t.border))),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Expanded(
                  child: TextField(
                    controller: inputController,
                    minLines: 1,
                    maxLines: 4,
                    textInputAction: TextInputAction.newline,
                    decoration: const InputDecoration(hintText: 'اسأل كوزمو AI أي سؤال دراسي، أو اطلب تلخيص ملف، أو ابحث في اختباراتك...', prefixIcon: Icon(Icons.chat_bubble_outline_rounded)),
                  ),
                ),
                const SizedBox(width: QsSpace.sm),
                QsPressable(
                  borderRadius: 999,
                  onTap: sending ? null : () => onSend(),
                  child: Container(
                    width: 48,
                    height: 48,
                    decoration: BoxDecoration(color: sending ? t.muted : t.coral, shape: BoxShape.circle),
                    child: sending
                        ? Padding(
                            padding: const EdgeInsets.all(14),
                            child: CircularProgressIndicator(strokeWidth: 2, color: t.ivory.withValues(alpha: .8)),
                          )
                        : const Icon(Icons.send_rounded, color: Color(0xFF0F172A), size: 21),
                  ),
                ),
              ],
            ),
          ),
        ],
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
      alignment: fromUser ? AlignmentDirectional.centerStart : AlignmentDirectional.centerEnd,
      child: Container(
        constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * 0.86),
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
          style: QsType.body(t).copyWith(color: fromUser ? t.ivory : t.text, height: 1.6),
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
            SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2, color: t.primary)),
            const SizedBox(width: 8),
            Text('Cosmo بيكتب…', style: QsType.micro(t)),
          ],
        ),
      ),
    );
  }
}
