import 'package:flutter/material.dart';
import 'package:speech_to_text/speech_to_text.dart';

import '../design/qs_effects.dart';
import '../design/qs_motion.dart';
import '../design/qs_tokens.dart';
import '../design/qs_widgets.dart';
import '../services/cosmo_attachments.dart';
import '../services/mobile_ai_service.dart';

class CosmoMessage {
  const CosmoMessage(
      {required this.text, required this.fromUser, this.attachmentName});

  final String text;
  final bool fromUser;

  /// The file that went with this message, shown above the words the way the
  /// web chat shows it.
  final String? attachmentName;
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
  final _speech = SpeechToText();
  final List<CosmoMessage> _messages = const [
    CosmoMessage(
        fromUser: false,
        text:
            'أهلًا بيك! أنا Cosmo. اسألني في سؤال دراسي أو اطلب شرحًا خطوة بخطوة.'),
  ].toList(growable: true);
  final List<CosmoAttachment> _attachments = [];
  bool _sending = false;
  bool _picking = false;
  bool _listening = false;
  String _interim = '';
  String? _note;
  bool _noteIsError = false;

  @override
  void dispose() {
    if (_listening) _speech.cancel();
    _inputController.dispose();
    _scrollController.dispose();
    super.dispose();
  }

  void _say(String message, {bool error = true}) {
    setState(() {
      _note = message;
      _noteIsError = error;
    });
  }

  void _clearNote() {
    if (_note == null) return;
    setState(() => _note = null);
  }

  Future<void> _attach() async {
    if (_sending || _picking) return;
    if (_attachments.length >= CosmoAttachments.maxCount) {
      _say('ملفان في الرسالة الواحدة كفاية. شيل واحد قبل ما تضيف التاني.');
      return;
    }
    setState(() => _picking = true);
    try {
      final picked = await CosmoAttachments.pick();
      if (picked == null) return;
      final total = _attachments.fold<int>(0, (sum, item) => sum + item.sizeBytes) +
          picked.sizeBytes;
      if (total > CosmoAttachments.maxBytes) {
        _say('الملفان مع بعض أكبر من 10 ميجابايت. ارفع ملفًا أصغر.');
        return;
      }
      if (!mounted) return;
      setState(() {
        _attachments.add(picked);
        _note = null;
      });
    } on CosmoAttachmentException catch (error) {
      if (mounted) _say(error.message);
    } finally {
      if (mounted) setState(() => _picking = false);
    }
  }

  void _removeAttachment(int index) {
    if (index < 0 || index >= _attachments.length) return;
    setState(() => _attachments.removeAt(index));
  }

  Future<void> _toggleDictation() async {
    if (_listening) {
      await _speech.stop();
      if (mounted) {
        setState(() {
          _listening = false;
          _interim = '';
        });
      }
      return;
    }
    if (_sending) return;
    final available = await _speech.initialize(
      onStatus: (status) {
        if (!mounted) return;
        if (status == 'done' || status == 'notListening') {
          setState(() {
            _listening = false;
            _interim = '';
          });
        }
      },
      onError: (error) {
        if (!mounted) return;
        setState(() {
          _listening = false;
          _interim = '';
        });
        _say(_dictationMessage(error.errorMsg));
      },
    );
    if (!mounted) return;
    if (!available) {
      _say('الإدخال الصوتي مش متاح على الجهاز ده. اتأكد إن إذن المايك مفتوح وجرّب تاني.');
      return;
    }
    final locale = await _dictationLocale();
    if (!mounted) return;
    setState(() {
      _listening = true;
      _interim = '';
      _note = null;
    });
    await _speech.listen(
      listenOptions: SpeechListenOptions(
        localeId: locale,
        listenFor: const Duration(seconds: 60),
        pauseFor: const Duration(seconds: 4),
        partialResults: true,
        cancelOnError: true,
      ),
      onResult: (result) {
        if (!mounted) return;
        final words = result.recognizedWords.trim();
        if (result.finalResult) {
          setState(() {
            _listening = false;
            _interim = '';
          });
          if (words.isNotEmpty) _appendDictation(words);
        } else if (words.isNotEmpty) {
          setState(() => _interim = words);
        }
      },
    );
  }

  /// Arabic first, because the app is Arabic first; the device's own locale is
  /// the fallback when no Arabic recognizer is installed.
  Future<String?> _dictationLocale() async {
    try {
      final locales = await _speech.locales();
      for (final wanted in ['ar-eg', 'ar_eg', 'ar-sa', 'ar']) {
        for (final locale in locales) {
          if (locale.localeId.toLowerCase() == wanted) return locale.localeId;
        }
      }
      for (final locale in locales) {
        if (locale.localeId.toLowerCase().startsWith('ar')) return locale.localeId;
      }
    } catch (_) {
      // No locale list: let the device decide.
    }
    return null;
  }

  String _dictationMessage(String code) {
    switch (code) {
      case 'error_no_match':
      case 'error_speech_timeout':
        return 'معلش، مسمعتش حاجة. دوس المايك واتكلم تاني.';
      case 'error_permission':
      case 'error_permission_or_restriction':
        return 'الإدخال الصوتي محتاج إذن المايك. افتحه من إعدادات التطبيق.';
      case 'error_network':
      case 'error_network_timeout':
        return 'التفريغ الصوتي محتاج إنترنت. جرّب تاني لما الاتصال يرجع.';
      default:
        return 'معلش، التفريغ الصوتي وقف. جرّب تاني.';
    }
  }

  void _appendDictation(String words) {
    final current = _inputController.text.trim();
    final next = current.isEmpty ? words : '$current $words';
    _inputController.value = TextEditingValue(
      text: next,
      selection: TextSelection.collapsed(offset: next.length),
    );
  }

  Future<void> _send() async {
    final prompt = _inputController.text.trim();
    if ((prompt.isEmpty && _attachments.isEmpty) || _sending) return;
    if (_listening) await _speech.stop();
    final sending = List<CosmoAttachment>.of(_attachments);
    final attachmentName = sending.isEmpty
        ? null
        : sending.map((attachment) => attachment.name).join(' + ');
    _inputController.clear();
    setState(() {
      _messages.add(CosmoMessage(
        fromUser: true,
        text: prompt.isEmpty
            ? 'مرفق: ${sending.first.name}'
            : prompt,
        attachmentName: attachmentName,
      ));
      _attachments.clear();
      _sending = true;
      _listening = false;
      _interim = '';
      _note = null;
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
      final answer =
          await _ai.ask(prompt, history: history, attachments: sending);
      if (mounted) {
        setState(
            () => _messages.add(CosmoMessage(fromUser: false, text: answer)));
      }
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
        attachments: _attachments,
        pickingAttachment: _picking,
        listening: _listening,
        interim: _interim,
        note: _note,
        noteIsError: _noteIsError,
        onAttach: _attach,
        onRemoveAttachment: _removeAttachment,
        onMic: _toggleDictation,
        onDismissNote: _clearNote,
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
    this.attachments = const [],
    this.pickingAttachment = false,
    this.listening = false,
    this.interim = '',
    this.note,
    this.noteIsError = false,
    this.onAttach,
    this.onRemoveAttachment,
    this.onMic,
    this.onDismissNote,
  });

  final List<CosmoMessage> messages;
  final bool sending;
  final TextEditingController inputController;
  final Future<void> Function() onSend;
  final ScrollController? scrollController;
  final List<CosmoAttachment> attachments;
  final bool pickingAttachment;
  final bool listening;

  /// What the recognizer is hearing right now, shown before it is committed
  /// to the composer.
  final String interim;
  final String? note;
  final bool noteIsError;
  final Future<void> Function()? onAttach;
  final ValueChanged<int>? onRemoveAttachment;
  final Future<void> Function()? onMic;
  final VoidCallback? onDismissNote;

  @override
  State<CosmoView> createState() => _CosmoViewState();
}

class _CosmoViewState extends State<CosmoView> {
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
    widget.onDismissNote?.call();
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
                      if (widget.sending && index == widget.messages.length) {
                        return const _TypingBubble();
                      }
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
                      if (widget.attachments.isNotEmpty)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 6),
                          child: Align(
                            alignment: AlignmentDirectional.centerStart,
                            child: Wrap(
                              spacing: QsSpace.xs,
                              runSpacing: QsSpace.xs,
                              children: [
                                for (var index = 0;
                                    index < widget.attachments.length;
                                    index++)
                                  _AttachmentChip(
                                    attachment: widget.attachments[index],
                                    onRemove: widget.onRemoveAttachment == null
                                        ? null
                                        : () =>
                                            widget.onRemoveAttachment!(index),
                                  ),
                              ],
                            ),
                          ),
                        ),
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
                            busy: widget.pickingAttachment,
                            onTap: widget.onAttach == null || widget.sending
                                ? null
                                : () => widget.onAttach!(),
                          ),
                          const SizedBox(width: 2),
                          _ComposerButton(
                            icon: widget.listening
                                ? Icons.mic_rounded
                                : Icons.mic_none_rounded,
                            tooltip: widget.listening
                                ? 'إيقاف الإدخال الصوتي'
                                : 'إدخال صوتي',
                            active: widget.listening,
                            onTap: widget.onMic == null || widget.sending
                                ? null
                                : () => widget.onMic!(),
                          ),
                          const Spacer(),
                          ValueListenableBuilder<TextEditingValue>(
                            valueListenable: widget.inputController,
                            builder: (context, value, child) => _SendButton(
                              sending: widget.sending,
                              canSend: value.text.trim().isNotEmpty ||
                                  widget.attachments.isNotEmpty,
                              onTap: () => widget.onSend(),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                if (widget.listening || widget.interim.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: _ListeningLine(interim: widget.interim),
                  ),
                if (widget.note != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: Text(
                      widget.note!,
                      style: QsType.micro(t).copyWith(
                          color: widget.noteIsError ? t.danger : t.muted),
                      textAlign: TextAlign.center,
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

class _ComposerButton extends StatelessWidget {
  const _ComposerButton(
      {required this.icon,
      required this.tooltip,
      required this.onTap,
      this.active = false,
      this.busy = false});

  final IconData icon;
  final String tooltip;
  final VoidCallback? onTap;

  /// The microphone while it is listening: the one button that changes state
  /// instead of just reacting to a press.
  final bool active;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return Tooltip(
      message: tooltip,
      child: QsPressable(
        borderRadius: 999,
        onTap: onTap,
        child: AnimatedContainer(
          duration: QsMotion.press,
          width: 40,
          height: 40,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: active ? t.coral.withValues(alpha: .16) : Colors.transparent,
            border: Border.all(
                color: active
                    ? t.coral.withValues(alpha: .45)
                    : Colors.transparent),
          ),
          child: busy
              ? Center(
                  child: SizedBox(
                    width: 15,
                    height: 15,
                    child: CircularProgressIndicator(
                        strokeWidth: 2, color: t.primary),
                  ),
                )
              : Icon(icon,
                  size: 20,
                  color: active
                      ? t.coral
                      : (onTap == null ? t.muted.withValues(alpha: .5) : t.muted)),
        ),
      ),
    );
  }
}

/// What the recognizer is hearing, before it is committed to the composer.
class _ListeningLine extends StatelessWidget {
  const _ListeningLine({required this.interim});

  final String interim;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Container(
          width: 7,
          height: 7,
          decoration:
              BoxDecoration(color: t.coral, shape: BoxShape.circle),
        ),
        const SizedBox(width: 7),
        Flexible(
          child: Text(
            interim.isEmpty
                ? 'بتسمع… اتكلم وهتلاقي كلامك في الخانة'
                : interim,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: QsType.micro(t).copyWith(color: t.coral),
          ),
        ),
      ],
    );
  }
}

/// One attached file above the composer: its kind, its name, its size, and the
/// way to take it off again.
class _AttachmentChip extends StatelessWidget {
  const _AttachmentChip({required this.attachment, this.onRemove});

  final CosmoAttachment attachment;
  final VoidCallback? onRemove;

  static IconData _iconFor(CosmoAttachment attachment) {
    if (attachment.isImage) return Icons.image_outlined;
    switch (CosmoAttachments.extensionOf(attachment.name)) {
      case 'pdf':
        return Icons.picture_as_pdf_outlined;
      case 'doc':
      case 'docx':
        return Icons.description_outlined;
      case 'xls':
      case 'xlsx':
        return Icons.table_chart_outlined;
      case 'ppt':
      case 'pptx':
        return Icons.slideshow_outlined;
      default:
        return Icons.notes_rounded;
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return Container(
      constraints: const BoxConstraints(maxWidth: 250),
      padding: const EdgeInsetsDirectional.fromSTEB(9, 4, 4, 4),
      decoration: BoxDecoration(
        color: t.isDark ? t.surface : t.surfaceStrong,
        borderRadius: BorderRadius.circular(QsRadius.chip),
        border: Border.all(color: t.border),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(_iconFor(attachment), size: 15, color: t.primary),
          const SizedBox(width: 6),
          Flexible(
            child: Text(
              attachment.name,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: QsType.micro(t).copyWith(color: t.text),
            ),
          ),
          const SizedBox(width: 6),
          Text(attachment.sizeLabel, style: QsType.micro(t)),
          if (onRemove != null) ...[
            const SizedBox(width: 2),
            QsPressable(
              borderRadius: 999,
              onTap: onRemove,
              child: Padding(
                padding: const EdgeInsets.all(4),
                child: Icon(Icons.close_rounded, size: 14, color: t.muted),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// The one action that has to feel alive: it presses in, fills with the accent
/// and shows its work while the answer is coming.
class _SendButton extends StatefulWidget {
  const _SendButton(
      {required this.sending, required this.canSend, required this.onTap});

  final bool sending;
  final bool canSend;
  final VoidCallback onTap;

  @override
  State<_SendButton> createState() => _SendButtonState();
}

class _SendButtonState extends State<_SendButton> {
  bool _down = false;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final enabled = !widget.sending && widget.canSend;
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
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            if (message.attachmentName != null) ...[
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.attach_file_rounded,
                      size: 13,
                      color: fromUser
                          ? t.ivory.withValues(alpha: .85)
                          : t.primary),
                  const SizedBox(width: 4),
                  Flexible(
                    child: Text(
                      message.attachmentName!,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: QsType.micro(t).copyWith(
                          color: fromUser
                              ? t.ivory.withValues(alpha: .85)
                              : t.muted),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 4),
            ],
            Text(
              message.text,
              style: QsType.body(t)
                  .copyWith(color: fromUser ? t.ivory : t.text, height: 1.6),
            ),
          ],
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
