import 'package:flutter/material.dart';

import '../data/quizspace_repository.dart';
import '../models/profile_models.dart';

/// One question while the super admin edits it.
class _AdminQuestion {
  _AdminQuestion({
    required this.id,
    required this.type,
    required String text,
    required List<String> options,
    required this.correctIndex,
    required this.hasKey,
  })  : textController = TextEditingController(text: text),
        optionControllers = options.map((option) => TextEditingController(text: option)).toList(growable: false);

  final String id;
  final String type;
  final TextEditingController textController;
  final List<TextEditingController> optionControllers;
  final bool hasKey;
  int correctIndex;

  bool get isEssay => type == 'essay';

  /// A question the server has no key for is the one case a human must settle.
  bool get needsFix => !isEssay && correctIndex < 0;

  Map<String, dynamic> toMap() {
    final options = optionControllers.map((controller) => controller.text.trim()).toList(growable: false);
    return {
      'id': id,
      'type': type,
      'text': textController.text.trim(),
      'options': options,
      if (!isEssay && correctIndex >= 0 && correctIndex < options.length) ...{
        'correctIndex': correctIndex,
        'correctAnswer': options[correctIndex],
      },
    };
  }

  void dispose() {
    textController.dispose();
    for (final controller in optionControllers) {
      controller.dispose();
    }
  }
}

/// Super-admin quiz editor.
///
/// Editing goes through the server function, and the answer keys stay on the
/// server: this screen only learns whether a key resolved. A question the
/// resolver could not key is shown as a problem with a right-answer picker, so
/// the fix is a human decision rather than a guessed key.
class AdminQuizEditorScreen extends StatefulWidget {
  const AdminQuizEditorScreen({super.key, required this.repository, this.initialQuizId});

  final QuizSpaceRepository repository;

  /// A quiz the caller already chose (for example a keyless question tapped on
  /// the admin overview), opened as soon as the screen mounts.
  final String? initialQuizId;

  @override
  State<AdminQuizEditorScreen> createState() => _AdminQuizEditorScreenState();
}

class _AdminQuizEditorScreenState extends State<AdminQuizEditorScreen> {
  final _searchController = TextEditingController();
  final _titleController = TextEditingController();
  final _descriptionController = TextEditingController();
  final _categoryController = TextEditingController();
  final _timeLimitController = TextEditingController(text: '0');

  List<Map<String, dynamic>> _problems = const [];
  List<QuizModel> _results = const [];
  List<_AdminQuestion> _questions = const [];
  String? _openQuizId;
  bool _loadingProblems = true;
  bool _searching = false;
  bool _opening = false;
  bool _saving = false;
  String? _error;
  String? _notice;

  @override
  void initState() {
    super.initState();
    _loadProblems();
    final initialQuizId = widget.initialQuizId?.trim() ?? '';
    if (initialQuizId.isNotEmpty) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _open(initialQuizId);
      });
    }
  }

  @override
  void dispose() {
    _searchController.dispose();
    _titleController.dispose();
    _descriptionController.dispose();
    _categoryController.dispose();
    _timeLimitController.dispose();
    for (final question in _questions) {
      question.dispose();
    }
    super.dispose();
  }

  Future<void> _loadProblems() async {
    setState(() => _loadingProblems = true);
    try {
      final problems = await widget.repository.loadAdminQuizKeyProblems();
      if (mounted) setState(() => _problems = problems);
    } catch (error) {
      if (mounted) {
        setState(() => _error = error is MobileSessionException ? error.message : 'تعذر تحميل الأسئلة الناقصة.');
      }
    } finally {
      if (mounted) setState(() => _loadingProblems = false);
    }
  }

  Future<void> _search() async {
    setState(() {
      _searching = true;
      _error = null;
    });
    try {
      final quizzes = await widget.repository.loadPublicQuizzes(search: _searchController.text.trim(), limit: 20);
      if (mounted) setState(() => _results = quizzes);
    } catch (error) {
      if (mounted) {
        setState(() => _error = error is MobileSessionException ? error.message : 'تعذر البحث في الاختبارات.');
      }
    } finally {
      if (mounted) setState(() => _searching = false);
    }
  }

  Future<void> _open(String quizId) async {
    setState(() {
      _opening = true;
      _error = null;
      _notice = null;
    });
    try {
      final audit = await widget.repository.loadAdminQuizAudit(quizId);
      final rawQuestions = audit['questions'];
      final next = <_AdminQuestion>[];
      if (rawQuestions is List) {
        for (final raw in rawQuestions) {
          if (raw is! Map) continue;
          final map = Map<String, dynamic>.from(raw);
          final options = map['options'] is List
              ? (map['options'] as List).map((item) => item.toString()).toList(growable: false)
              : const <String>[];
          next.add(_AdminQuestion(
            id: (map['question_id'] ?? '').toString(),
            type: (map['type'] ?? 'mcq').toString(),
            text: (map['text'] ?? '').toString(),
            options: options.isEmpty ? const ['', '', '', ''] : options,
            correctIndex: map['correct_index'] is num ? (map['correct_index'] as num).round() : -1,
            hasKey: map['has_key'] == true,
          ));
        }
      }
      if (!mounted) return;
      for (final question in _questions) {
        question.dispose();
      }
      setState(() {
        _openQuizId = quizId;
        _titleController.text = (audit['title'] ?? '').toString();
        _descriptionController.text = (audit['description'] ?? '').toString();
        _categoryController.text = (audit['category'] ?? '').toString();
        _timeLimitController.text = (audit['time_limit'] is num ? (audit['time_limit'] as num).round() : 0).toString();
        _questions = next;
      });
    } catch (error) {
      if (mounted) {
        setState(() => _error = error is MobileSessionException ? error.message : 'تعذر قراءة أسئلة الاختبار.');
      }
    } finally {
      if (mounted) setState(() => _opening = false);
    }
  }

  Future<void> _save() async {
    final quizId = _openQuizId;
    if (quizId == null) return;
    setState(() {
      _saving = true;
      _error = null;
      _notice = null;
    });
    try {
      await widget.repository.adminUpdateQuiz(quizId, {
        'title': _titleController.text.trim(),
        'description': _descriptionController.text,
        'category': _categoryController.text.trim(),
        'time_limit': int.tryParse(_timeLimitController.text.trim()) ?? 0,
        'questions': _questions.map((question) => question.toMap()).toList(growable: false),
      });
      await _open(quizId);
      await _loadProblems();
      if (mounted) setState(() => _notice = 'اتحفظ التعديل. راجع تحذيرات المفاتيح تحت.');
    } catch (error) {
      if (mounted) {
        setState(() => _error = error is MobileSessionException ? error.message : 'تعذر حفظ التعديل.');
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final needsFix = _questions.where((question) => question.needsFix).length;
    return Scaffold(
      appBar: AppBar(
        title: const Text('محرر الاختبارات ومفاتيح الإجابة'),
        leading: IconButton(
          onPressed: () => Navigator.of(context).pop(),
          tooltip: 'رجوع',
          icon: const Icon(Icons.arrow_forward_rounded),
        ),
        actions: [
          IconButton(onPressed: _loadProblems, tooltip: 'تحديث', icon: const Icon(Icons.refresh_rounded)),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(18, 16, 18, 32),
        children: [
          if (_error != null) _Banner(text: _error!, tone: _BannerTone.error),
          if (_notice != null) _Banner(text: _notice!, tone: _BannerTone.ok),
          _problemsCard(),
          const SizedBox(height: 18),
          TextField(
            controller: _searchController,
            textInputAction: TextInputAction.search,
            onSubmitted: (_) => _search(),
            decoration: InputDecoration(
              labelText: 'ابحث باسم الاختبار',
              prefixIcon: const Icon(Icons.search_rounded),
              suffixIcon: IconButton(onPressed: _search, icon: const Icon(Icons.arrow_back_rounded)),
            ),
          ),
          if (_searching) const Padding(padding: EdgeInsets.all(12), child: LinearProgressIndicator()),
          for (final quiz in _results)
            ListTile(
              dense: true,
              title: Text(quiz.title, maxLines: 1, overflow: TextOverflow.ellipsis),
              subtitle: Text('${quiz.questionsCount} سؤال', style: TextStyle(color: Colors.white.withValues(alpha: 0.6), fontSize: 12)),
              trailing: const Icon(Icons.edit_outlined, size: 18),
              onTap: () => _open(quiz.id),
            ),
          if (_opening) const Padding(padding: EdgeInsets.all(12), child: LinearProgressIndicator()),
          if (_openQuizId != null) ...[
            const SizedBox(height: 18),
            _editorCard(needsFix),
          ],
        ],
      ),
    );
  }

  Widget _problemsCard() {
    return Card(
      color: _problems.isEmpty ? const Color(0xFF1B2A24) : const Color(0xFF2A1B22),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(_problems.isEmpty ? Icons.verified_rounded : Icons.report_gmailerrorred_rounded,
                    color: _problems.isEmpty ? const Color(0xFF6EE7B7) : const Color(0xFFFCA5A5)),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    _problems.isEmpty
                        ? 'كل الأسئلة الموضوعية لها مفتاح على السيرفر'
                        : '${_problems.length} سؤال من غير مفتاح إجابة',
                    style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
                  ),
                ),
                if (_loadingProblems) const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)),
              ],
            ),
            if (_problems.isNotEmpty) ...[
              const SizedBox(height: 6),
              Text('دول أسئلة المفروض حد يحدد إجابتها الصح، ومش بيتخمنوا.', style: TextStyle(color: Colors.white.withValues(alpha: 0.7), fontSize: 12)),
              const SizedBox(height: 8),
              for (final problem in _problems.take(8))
                InkWell(
                  onTap: () => _open((problem['quiz_id'] ?? '').toString()),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 5),
                    child: Text(
                      '${problem['quiz_title']} · ${problem['text']}',
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                    ),
                  ),
                ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _editorCard(int needsFix) {
    return Card(
      color: const Color(0xFF21164A),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            TextField(controller: _titleController, decoration: const InputDecoration(labelText: 'اسم الاختبار')),
            const SizedBox(height: 8),
            TextField(controller: _descriptionController, maxLines: 2, decoration: const InputDecoration(labelText: 'الوصف')),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(child: TextField(controller: _categoryController, decoration: const InputDecoration(labelText: 'التصنيف'))),
                const SizedBox(width: 10),
                SizedBox(
                  width: 110,
                  child: TextField(
                    controller: _timeLimitController,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(labelText: 'الوقت (ث)'),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 14),
            for (var index = 0; index < _questions.length; index++) _questionCard(index),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: Text(
                    needsFix > 0 ? '$needsFix سؤال لسه محتاج إجابة صح' : 'كل الأسئلة الموضوعية لها مفتاح',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w800,
                      color: needsFix > 0 ? const Color(0xFFFCA5A5) : const Color(0xFF6EE7B7),
                    ),
                  ),
                ),
                FilledButton.icon(
                  onPressed: _saving ? null : _save,
                  icon: _saving ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.save_rounded),
                  label: const Text('حفظ'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _questionCard(int index) {
    final question = _questions[index];
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: question.needsFix ? const Color(0xFF3A1D26) : const Color(0xFF171033),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: question.needsFix ? const Color(0xFFFCA5A5) : Colors.white12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Text('${index + 1} · ${question.type}', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: Colors.white.withValues(alpha: 0.6))),
              const Spacer(),
              if (question.needsFix)
                const Text('مفيش مفتاح — اختر الإجابة الصح', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: Color(0xFFFCA5A5)))
              else if (!question.isEssay)
                const Text('المفتاح محفوظ على السيرفر', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: Color(0xFF6EE7B7))),
            ],
          ),
          const SizedBox(height: 6),
          TextField(controller: question.textController, maxLines: 2, decoration: const InputDecoration(isDense: true, labelText: 'نص السؤال')),
          if (!question.isEssay) ...[
            const SizedBox(height: 6),
            RadioGroup<int>(
              groupValue: question.correctIndex,
              onChanged: (value) => setState(() => question.correctIndex = value ?? -1),
              child: Column(
                children: [
                  for (var optionIndex = 0; optionIndex < question.optionControllers.length; optionIndex++)
                    Row(
                      children: [
                        Radio<int>(value: optionIndex),
                        Expanded(
                          child: TextField(
                            controller: question.optionControllers[optionIndex],
                            decoration: InputDecoration(isDense: true, labelText: 'اختيار ${optionIndex + 1}'),
                          ),
                        ),
                      ],
                    ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

enum _BannerTone { ok, error }

class _Banner extends StatelessWidget {
  const _Banner({required this.text, required this.tone});

  final String text;
  final _BannerTone tone;

  @override
  Widget build(BuildContext context) {
    final ok = tone == _BannerTone.ok;
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(
        color: ok ? const Color(0xFF123328) : const Color(0xFF3A1D26),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: ok ? const Color(0xFF6EE7B7) : const Color(0xFFFCA5A5)),
      ),
      child: Text(text, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: ok ? const Color(0xFF6EE7B7) : const Color(0xFFFCA5A5))),
    );
  }
}
