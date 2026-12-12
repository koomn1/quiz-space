import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';

import '../data/quizspace_repository.dart';
import '../design/qs_motion.dart';
import '../design/qs_tokens.dart';
import '../design/qs_widgets.dart';
import '../services/extraction_service.dart';

/// One question being edited in the creator.
class QuizQuestionDraft {
  QuizQuestionDraft({int optionCount = 4})
      : question = TextEditingController(),
        options = List.generate(optionCount, (_) => TextEditingController());

  final TextEditingController question;
  final List<TextEditingController> options;
  int correctIndex = 0;

  /// The question's own id when this draft came from a quiz already stored, so
  /// an edit keeps the row the answer key is attached to.
  String? questionId;

  Map<String, dynamic> toMap() {
    // Trailing blank options are not part of the question: a two-option quiz
    // stays a two-option quiz when its maker opens it and saves.
    var kept = options.length;
    while (kept > 2 && options[kept - 1].text.trim().isEmpty) {
      kept--;
    }
    final texts = options.take(kept).map((controller) => controller.text.trim()).toList(growable: false);
    final key = correctIndex >= 0 && correctIndex < kept ? correctIndex : 0;
    return {
      if (questionId != null && questionId!.isNotEmpty) 'id': questionId!,
      'question': question.text.trim(),
      'options': texts,
      'correctAnswer': texts[key],
    };
  }

  void dispose() {
    question.dispose();
    for (final controller in options) {
      controller.dispose();
    }
  }
}

/// «إنشاء اختبار» on the web tokens: the same form, the same fields, the
/// question cards and the coral publish button.
class QuizCreatorScreen extends StatefulWidget {
  const QuizCreatorScreen({super.key, required this.repository, this.initialQuizId});

  final QuizSpaceRepository repository;

  /// When set, the screen opens as an edit of this quiz: the form arrives filled
  /// from the server's draft and saving patches that quiz instead of creating a
  /// new one. The server decides whether this account may, and answers no to
  /// anyone but the quiz's own maker.
  final String? initialQuizId;

  @override
  State<QuizCreatorScreen> createState() => _QuizCreatorScreenState();
}

class _QuizCreatorScreenState extends State<QuizCreatorScreen> {
  final _formKey = GlobalKey<FormState>();
  final _titleController = TextEditingController();
  final _descriptionController = TextEditingController();
  final _categoryController = TextEditingController(text: 'عام');
  final List<QuizQuestionDraft> _questions = [QuizQuestionDraft()];
  bool _saving = false;
  String? _error;
  bool _extracting = false;
  double _uploadProgress = 0;
  String? _extractionNote;

  /// Set while this screen is an edit: the quiz being changed, and why it could
  /// not be opened if it could not.
  String? _editingQuizId;
  String? _draftError;
  bool _loadingDraft = false;

  bool get _isEditing => _editingQuizId != null;

  @override
  void initState() {
    super.initState();
    final quizId = widget.initialQuizId;
    if (quizId != null && quizId.isNotEmpty) {
      _editingQuizId = quizId;
      _loadDraft(quizId);
    }
  }

  /// Opens the quiz already filled: its questions, its options and the option
  /// the maker marked. The answer key comes from the server for this account
  /// alone, so a draft never arrives for someone else's quiz.
  Future<void> _loadDraft(String quizId) async {
    setState(() {
      _loadingDraft = true;
      _extractionNote = 'بنفتح الاختبار...';
    });
    try {
      final draft = await widget.repository.loadQuizEditDraft(quizId);
      if (!mounted) return;
      final drafts = <QuizQuestionDraft>[];
      var missingKeys = 0;
      for (final question in draft.questions) {
        final optionCount = question.options.length.clamp(2, 8);
        final item = QuizQuestionDraft(optionCount: optionCount)
          ..questionId = question.id.isEmpty ? null : question.id;
        item.question.text = question.text;
        for (var index = 0; index < optionCount; index++) {
          item.options[index].text = index < question.options.length ? question.options[index] : '';
        }
        final key = question.correctIndex;
        if (key != null && key >= 0 && key < optionCount) {
          item.correctIndex = key;
        } else {
          item.correctIndex = 0;
          missingKeys++;
        }
        drafts.add(item);
      }
      if (drafts.isEmpty) {
        setState(() {
          _loadingDraft = false;
          _draftError = 'الاختبار ده مش فيه أسئلة تتعدل.';
        });
        return;
      }
      for (final item in _questions) {
        item.dispose();
      }
      setState(() {
        _titleController.text = draft.title;
        _descriptionController.text = draft.description;
        _categoryController.text = draft.category.isEmpty ? 'عام' : draft.category;
        _questions
          ..clear()
          ..addAll(drafts);
        _loadingDraft = false;
        _draftError = null;
        _extractionNote = missingKeys > 0
            ? 'فيه $missingKeys سؤال من غير إجابة صح محفوظة. اختار الإجابة الصح قبل الحفظ.'
            : null;
      });
    } catch (error) {
      if (!mounted) return;
      final message = error is MobileSessionException
          ? error.message
          : 'تعذر فتح الاختبار للتعديل. حاول مرة أخرى.';
      setState(() {
        _loadingDraft = false;
        _draftError = message;
        _error = message;
      });
    }
  }

  @override
  void dispose() {
    _titleController.dispose();
    _descriptionController.dispose();
    _categoryController.dispose();
    for (final question in _questions) {
      question.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    FocusManager.instance.primaryFocus?.unfocus();
    // An edit that could not be opened must not be saved as an empty quiz.
    if (_draftError != null) {
      setState(() => _error = _draftError);
      return;
    }
    if (!(_formKey.currentState?.validate() ?? false)) return;
    for (final question in _questions) {
      if (question.question.text.trim().isEmpty || question.options.take(2).any((item) => item.text.trim().isEmpty)) {
        setState(() => _error = 'اكتب نص كل سؤال وأول اختيارين على الأقل.');
        return;
      }
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final quiz = _isEditing
          ? await widget.repository.updateOwnQuiz(
              quizId: _editingQuizId!,
              title: _titleController.text,
              description: _descriptionController.text,
              category: _categoryController.text,
              questions: _questions.map((item) => item.toMap()).toList(growable: false),
            )
          : await widget.repository.createQuiz(
              title: _titleController.text,
              description: _descriptionController.text,
              category: _categoryController.text,
              questions: _questions.map((item) => item.toMap()).toList(growable: false),
            );
      if (!mounted) return;
      await showDialog<void>(
        context: context,
        builder: (_) => AlertDialog(
          title: Text(_isEditing ? 'اتحفظ التعديل' : 'اتحفظ الاختبار'),
          content: Text(_isEditing
              ? 'بقى «${quiz.title}» بالتعديل الجديد. هتلاقيه في استكشاف زي ما سيبته.'
              : 'تم نشر «${quiz.title}» في حسابك. تقدر تراجعه من تبويب اختباراتي.'),
          actions: [TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('تمام'))],
        ),
      );
      if (!mounted) return;
      if (_isEditing) {
        Navigator.of(context).pop();
        return;
      }
      _resetForm();
    } catch (error) {
      if (mounted) {
        setState(() => _error = error is MobileSessionException ? error.message : 'تعذر حفظ الاختبار. حاول مرة أخرى.');
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  void _resetForm() {
    _titleController.clear();
    _descriptionController.clear();
    _categoryController.text = 'عام';
    for (final question in _questions) {
      question.dispose();
    }
    setState(() {
      _questions
        ..clear()
        ..add(QuizQuestionDraft());
      _error = null;
    });
  }

  /// Attaches a document and lets the server read it, the same way the web
  /// create flow does: signed upload, worker job, questions land in the draft
  /// for the creator to review before publishing.
  Future<void> _attachAndExtract() async {
    FocusManager.instance.primaryFocus?.unfocus();
    final picked = await FilePicker.pickFiles(
      withData: true,
      type: FileType.custom,
      allowedExtensions: ExtractionService.allowedExtensions,
    );
    if (picked == null || picked.files.isEmpty) return;
    final file = picked.files.first;
    final bytes = file.bytes;
    if (bytes == null || bytes.isEmpty) {
      setState(() => _error = 'تعذر قراءة الملف من الجهاز. جرّب ملفًا آخر.');
      return;
    }
    setState(() {
      _extracting = true;
      _uploadProgress = 0;
      _extractionNote = 'بيتم رفع الملف...';
      _error = null;
    });
    try {
      final job = await ExtractionService(repository: widget.repository).run(
        fileName: file.name,
        bytes: bytes,
        onUploadProgress: (fraction) {
          if (!mounted) return;
          setState(() {
            _uploadProgress = fraction;
            if (fraction >= 1) _extractionNote = 'اترفع الملف. بيتم قراءة الأسئلة...';
          });
        },
        onJob: (job) {
          if (!mounted) return;
          setState(() {
            if (job.progress > 0 && job.progress <= 100) _uploadProgress = job.progress / 100;
            final message = (job.message ?? '').trim();
            if (message.isNotEmpty) _extractionNote = message;
          });
        },
      );
      if (!mounted) return;
      final drafts = <QuizQuestionDraft>[];
      var needsReview = 0;
      for (final raw in job.questions.take(200)) {
        final text = (raw['text'] ?? raw['question'] ?? '').toString().trim();
        final rawOptions = raw['options'];
        final options = rawOptions is List
            ? rawOptions.map((item) => item.toString().trim()).where((item) => item.isNotEmpty).toList(growable: false)
            : const <String>[];
        if (text.isEmpty || options.length < 2) continue;
        final draft = QuizQuestionDraft();
        draft.question.text = text;
        for (var index = 0; index < draft.options.length; index++) {
          draft.options[index].text = index < options.length ? options[index] : '';
        }
        final key = raw['correctIndex'] is num ? (raw['correctIndex'] as num).round() : -1;
        final resolved = key >= 0 && key < options.length && key < draft.options.length;
        // Never invent a key: an unresolved one stays at the form's own default
        // and is counted, so the creator sees what to check before publishing.
        draft.correctIndex = resolved ? key : 0;
        if (!resolved) needsReview++;
        drafts.add(draft);
      }
      if (drafts.isEmpty) {
        setState(() {
          _extracting = false;
          _uploadProgress = 0;
          _extractionNote = null;
          _error = 'مفيش أسئلة صالحة اتقرأت من الملف ده. جرّب ملفًا أوضح.';
        });
        return;
      }
      for (final item in _questions) {
        item.dispose();
      }
      setState(() {
        if (_titleController.text.trim().isEmpty) _titleController.text = (job.title ?? '').trim();
        _questions
          ..clear()
          ..addAll(drafts);
        _extracting = false;
        _uploadProgress = 0;
        _extractionNote = 'اتقرأ ${drafts.length} سؤال من «${file.name}»'
            '${needsReview > 0 ? '، و$needsReview سؤال محتاج مراجعة الإجابة الصح' : ''}. راجعهم قبل النشر.';
        _error = null;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _extracting = false;
        _uploadProgress = 0;
        _extractionNote = null;
        _error = error is MobileSessionException ? error.message : 'تعذر استخراج الأسئلة من الملف. حاول مرة أخرى.';
      });
    }
  }

  void _addQuestion() {
    if (_questions.length >= 200) return;
    setState(() => _questions.add(QuizQuestionDraft()));
  }

  void _removeQuestion(int index) {
    if (_questions.length == 1) return;
    final item = _questions.removeAt(index);
    item.dispose();
    setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: QuizCreatorForm(
        editing: _isEditing,
        onBack: _isEditing && Navigator.of(context).canPop()
            ? () => Navigator.of(context).pop()
            : null,
        formKey: _formKey,
        titleController: _titleController,
        descriptionController: _descriptionController,
        categoryController: _categoryController,
        questions: _questions,
        saving: _saving || _loadingDraft,
        error: _error,
        extracting: _extracting,
        uploadProgress: _uploadProgress,
        extractionNote: _extractionNote,
        onAttach: _extracting ? null : _attachAndExtract,
        onAddQuestion: _addQuestion,
        onRemoveQuestion: _removeQuestion,
        onSave: _save,
      ),
    );
  }
}

/// Pure form so the layout can be captured without a repository.
class QuizCreatorForm extends StatelessWidget {
  const QuizCreatorForm({
    super.key,
    this.editing = false,
    this.onBack,
    required this.formKey,
    required this.titleController,
    required this.descriptionController,
    required this.categoryController,
    required this.questions,
    required this.saving,
    required this.error,
    this.extracting = false,
    this.uploadProgress = 0,
    this.extractionNote,
    this.onAttach,
    required this.onAddQuestion,
    required this.onRemoveQuestion,
    required this.onSave,
  });

  final bool editing;
  final VoidCallback? onBack;
  final GlobalKey<FormState> formKey;
  final TextEditingController titleController;
  final TextEditingController descriptionController;
  final TextEditingController categoryController;
  final List<QuizQuestionDraft> questions;
  final bool saving;
  final String? error;
  final bool extracting;
  final double uploadProgress;
  final String? extractionNote;
  final Future<void> Function()? onAttach;
  final VoidCallback onAddQuestion;
  final ValueChanged<int> onRemoveQuestion;
  final Future<void> Function() onSave;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return ColoredBox(
      color: t.canvas,
      child: Form(
        key: formKey,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(QsSpace.page, QsSpace.lg, QsSpace.page, QsSpace.xl),
          children: [
            if (onBack != null)
              Align(
                alignment: AlignmentDirectional.centerStart,
                child: QsPressable(
                  borderRadius: QsRadius.tile,
                  onTap: onBack!,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 4),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.arrow_forward_rounded, size: 18, color: t.muted),
                        const SizedBox(width: 6),
                        Text('رجوع', style: QsType.small(t)),
                      ],
                    ),
                  ),
                ),
              ),
            QsEntrance(child: Text(editing ? 'تعديل الاختبار' : 'استوديو صياغة الأسئلة والاختبارات', style: QsType.hero(t).copyWith(fontSize: 24))),
            const SizedBox(height: 6),
            QsEntrance(index: 1, child: Text(
              editing
                  ? 'الأسئلة زي ما سبتها. عدّل اللي تحبه واضغط حفظ، والاختبار بيفضل هو هو.'
                  : 'اختر طريقتك المفضلة لبدء صياغة اختبار حديث ومشاركته فوراً مع شبكتك العلمية.',
              style: QsType.small(t),
            )),
            const SizedBox(height: QsSpace.lg),
            QsEntrance(
              index: 2,
              child: QsCard(
                child: Column(
                  children: [
                    TextFormField(
                      controller: titleController,
                      textInputAction: TextInputAction.next,
                      maxLength: 160,
                      decoration: const InputDecoration(labelText: 'اسم الاختبار', prefixIcon: Icon(Icons.title_rounded)),
                      validator: (value) => (value ?? '').trim().length < 2 ? 'اكتب اسمًا واضحًا للاختبار.' : null,
                    ),
                    const SizedBox(height: 4),
                    TextFormField(
                      controller: descriptionController,
                      maxLines: 3,
                      maxLength: 4000,
                      decoration: const InputDecoration(labelText: 'الوصف (اختياري)', prefixIcon: Icon(Icons.notes_rounded)),
                    ),
                    const SizedBox(height: 4),
                    TextFormField(
                      controller: categoryController,
                      maxLength: 80,
                      decoration: const InputDecoration(labelText: 'التصنيف', prefixIcon: Icon(Icons.category_outlined)),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: QsSpace.lg),
            QsEntrance(
              index: 3,
              child: QsCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text('استخراج الأسئلة من ملف', style: QsType.section(t)),
                    const SizedBox(height: 6),
                    Text(
                      'PDF أو Word أو نص، لحد 12 ميجابايت. السيرفر بيقرأ الملف ويرجّع الأسئلة في نفس الصفحة، وتراجعها قبل النشر.',
                      style: QsType.small(t),
                    ),
                    const SizedBox(height: QsSpace.md),
                    QsGhostButton(
                      label: extracting ? 'بيتم الاستخراج...' : 'إرفاق ملف واستخراج الأسئلة',
                      icon: extracting ? null : Icons.upload_file_rounded,
                      onPressed: onAttach == null ? null : () => onAttach!(),
                    ),
                    if (extracting) ...[
                      const SizedBox(height: QsSpace.md),
                      ClipRRect(
                        borderRadius: BorderRadius.circular(999),
                        child: LinearProgressIndicator(
                          value: uploadProgress > 0 && uploadProgress < 1 ? uploadProgress : null,
                          minHeight: 6,
                          backgroundColor: t.border,
                          valueColor: AlwaysStoppedAnimation<Color>(t.primary),
                        ),
                      ),
                    ],
                    if (extractionNote != null) ...[
                      const SizedBox(height: 8),
                      Text(extractionNote!, style: QsType.small(t)),
                    ],
                  ],
                ),
              ),
            ),
            const SizedBox(height: QsSpace.xl),
            QsEntrance(
              index: 3,
              child: Row(
                children: [
                  Expanded(child: Text('الأسئلة', style: QsType.section(t))),
                  QsPill(label: '${questions.length}/200', tone: QsPillTone.neutral),
                ],
              ),
            ),
            const SizedBox(height: QsSpace.md),
            for (var index = 0; index < questions.length; index++)
              QsEntrance(
                index: 4 + index.clamp(0, 4),
                child: Padding(
                  padding: const EdgeInsets.only(bottom: QsSpace.md),
                  child: _QuestionCard(
                    index: index,
                    state: questions[index],
                    canRemove: questions.length > 1,
                    onRemove: () => onRemoveQuestion(index),
                  ),
                ),
              ),
            QsEntrance(
              index: 9,
              child: QsGhostButton(label: 'إضافة سؤال', icon: Icons.add_rounded, onPressed: onAddQuestion),
            ),
            if (error != null) ...[
              const SizedBox(height: QsSpace.md),
              Text(error!, style: QsType.small(t).copyWith(color: t.danger)),
            ],
            const SizedBox(height: QsSpace.lg),
            QsEntrance(
              index: 10,
              child: QsPrimaryButton(
                label: saving ? 'بيتم الحفظ...' : (editing ? 'احفظ التعديل' : 'حفظ ونشر الاختبار'),
                icon: saving ? null : Icons.publish_rounded,
                busy: saving,
                onPressed: saving ? null : () => onSave(),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _QuestionCard extends StatefulWidget {
  const _QuestionCard({required this.index, required this.state, required this.canRemove, required this.onRemove});

  final int index;
  final QuizQuestionDraft state;
  final bool canRemove;
  final VoidCallback onRemove;

  @override
  State<_QuestionCard> createState() => _QuestionCardState();
}

class _QuestionCardState extends State<_QuestionCard> {
  static const _letters = ['أ', 'ب', 'ج', 'د'];

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final state = widget.state;
    return QsCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              QsPill(label: '${widget.index + 1}', tone: QsPillTone.teal, filled: true),
              const SizedBox(width: 8),
              Expanded(child: Text('السؤال ${widget.index + 1}', style: QsType.cardTitle(t).copyWith(fontSize: 15))),
              if (widget.canRemove)
                QsPressable(
                  borderRadius: QsRadius.tile,
                  onTap: widget.onRemove,
                  child: Container(
                    width: 34,
                    height: 34,
                    decoration: BoxDecoration(color: t.surfaceStrong, borderRadius: BorderRadius.circular(QsRadius.tile), border: Border.all(color: t.border)),
                    child: Icon(Icons.delete_outline_rounded, size: 17, color: t.danger),
                  ),
                ),
            ],
          ),
          const SizedBox(height: QsSpace.md),
          TextField(
            controller: state.question,
            maxLines: 3,
            decoration: const InputDecoration(labelText: 'نص السؤال', prefixIcon: Icon(Icons.help_outline_rounded)),
          ),
          const SizedBox(height: QsSpace.md),
          for (var index = 0; index < state.options.length; index++)
            Padding(
              padding: const EdgeInsets.only(bottom: QsSpace.sm),
              child: Row(
                children: [
                  QsPressable(
                    borderRadius: 999,
                    onTap: () => setState(() => state.correctIndex = index),
                    child: Container(
                      width: 34,
                      height: 34,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: state.correctIndex == index ? t.primary : t.surfaceStrong,
                        shape: BoxShape.circle,
                        border: Border.all(color: state.correctIndex == index ? t.primary : t.border),
                      ),
                      child: Text(
                        index < _letters.length ? _letters[index] : '${index + 1}',
                        style: QsType.micro(t).copyWith(
                          color: state.correctIndex == index ? t.ivory : t.muted,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: QsSpace.sm),
                  Expanded(
                    child: TextField(
                      controller: state.options[index],
                      decoration: InputDecoration(labelText: 'الاختيار ${index + 1}'),
                    ),
                  ),
                ],
              ),
            ),
          Text('اضغط الحرف بجانب الإجابة الصحيحة.', style: QsType.micro(t)),
        ],
      ),
    );
  }
}
