import 'package:flutter/material.dart';

import '../data/quizspace_repository.dart';
import '../widgets/native_fx.dart';
import 'admin_quiz_editor_screen.dart';

/// The super admin's home screen: the platform numbers, and the work that is
/// actually waiting. A keyless objective question is the one admin job the
/// server cannot settle by itself, so the list sits here and opens the editor
/// on the quiz it belongs to.
class AdminOverviewScreen extends StatefulWidget {
  const AdminOverviewScreen({super.key, required this.repository});

  final QuizSpaceRepository repository;

  @override
  State<AdminOverviewScreen> createState() => _AdminOverviewScreenState();
}

class _AdminOverviewScreenState extends State<AdminOverviewScreen> {
  AdminOverview? _overview;
  List<Map<String, dynamic>> _problems = const [];
  bool _loading = true;
  String? _error;
  String? _problemsError;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
      _problemsError = null;
    });
    try {
      final overview = await widget.repository.loadAdminOverview();
      if (mounted) setState(() => _overview = overview);
    } catch (error) {
      if (mounted) {
        setState(() => _error = error is MobileSessionException ? error.message : 'تعذر تحميل لوحة الإدارة.');
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
    try {
      final problems = await widget.repository.loadAdminQuizKeyProblems();
      if (mounted) setState(() => _problems = problems);
    } catch (error) {
      if (mounted) {
        setState(() => _problemsError = error is MobileSessionException ? error.message : 'تعذر تحميل الأسئلة الناقصة.');
      }
    }
  }

  void _openEditor({String? quizId}) {
    Navigator.of(context).push(MaterialPageRoute(
      builder: (_) => AdminQuizEditorScreen(repository: widget.repository, initialQuizId: quizId),
    ));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('لوحة السوبر أدمن'),
        leading: IconButton(
          onPressed: () => Navigator.of(context).pop(),
          tooltip: 'رجوع',
          icon: const Icon(Icons.arrow_forward_rounded),
        ),
        actions: [
          IconButton(onPressed: _load, tooltip: 'تحديث', icon: const Icon(Icons.refresh_rounded)),
        ],
      ),
      body: _loading
          ? const SingleChildScrollView(padding: EdgeInsets.all(20), child: NativeSkeleton(cards: 4))
          : _error != null
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(mainAxisSize: MainAxisSize.min, children: [
                      const Icon(Icons.lock_outline_rounded, size: 54, color: Colors.white38),
                      const SizedBox(height: 12),
                      Text(_error!, textAlign: TextAlign.center),
                      const SizedBox(height: 16),
                      FilledButton.icon(
                        onPressed: _load,
                        icon: const Icon(Icons.refresh_rounded),
                        label: const Text('إعادة المحاولة'),
                      ),
                    ]),
                  ),
                )
              : ListView(
                  padding: const EdgeInsets.fromLTRB(20, 18, 20, 32),
                  children: [
                    const Text('مؤشرات المنصة', style: TextStyle(fontSize: 24, fontWeight: FontWeight.w900)),
                    const SizedBox(height: 7),
                    Text(
                      'الأرقام من الخادم، وكل صلاحية إدارية يتم تأكيدها على الخادم قبل التنفيذ.',
                      style: TextStyle(color: Colors.white.withValues(alpha: 0.6), height: 1.4),
                    ),
                    const SizedBox(height: 20),
                    _AdminMetric(label: 'المستخدمون', value: _overview?.users ?? 0, icon: Icons.people_alt_outlined),
                    _AdminMetric(label: 'الاختبارات', value: _overview?.quizzes ?? 0, icon: Icons.library_books_outlined),
                    _AdminMetric(label: 'المحاولات المحفوظة', value: _overview?.completions ?? 0, icon: Icons.task_alt_rounded),
                    const SizedBox(height: 22),
                    _keyProblemsCard(),
                    const SizedBox(height: 14),
                    _editorCard(),
                    const SizedBox(height: 14),
                    _notBuiltCard(),
                  ],
                ),
    );
  }

  Widget _keyProblemsCard() {
    final hasProblems = _problems.isNotEmpty;
    final accent = hasProblems ? const Color(0xFFFCA5A5) : const Color(0xFF6EE7B7);
    final title = _problemsError != null
        ? 'تعذر تحميل الأسئلة الناقصة'
        : hasProblems
            ? '${_problems.length} سؤال من غير مفتاح إجابة'
            : 'كل أسئلة البنك عندها مفتاح إجابة';
    return Card(
      color: hasProblems ? const Color(0xFF2A1B22) : const Color(0xFF1B2A24),
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Icon(
              _problemsError != null
                  ? Icons.error_outline_rounded
                  : hasProblems
                      ? Icons.report_gmailerrorred_rounded
                      : Icons.verified_rounded,
              color: accent,
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Text(title, style: const TextStyle(fontWeight: FontWeight.w800)),
            ),
          ]),
          const SizedBox(height: 8),
          Text(
            _problemsError != null
                ? _problemsError!
                : hasProblems
                    ? 'اضغط على أي سؤال لتفتحه في المحرر وتحدد إجابته الصحيحة. الخادم يرفض الحفظ لو المفتاح لسه مش معروف.'
                    : 'مفيش سؤال محتاج تصحيح دلوقتي.',
            style: TextStyle(color: Colors.white.withValues(alpha: 0.72), height: 1.45),
          ),
          if (hasProblems) ...[
            const SizedBox(height: 10),
            for (final problem in _problems.take(8))
              ListTile(
                contentPadding: EdgeInsets.zero,
                dense: true,
                title: Text(
                  (problem['quiz_title'] ?? '').toString(),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                ),
                subtitle: Text(
                  (problem['text'] ?? '').toString(),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(color: Colors.white.withValues(alpha: 0.62), fontSize: 12),
                ),
                trailing: const Icon(Icons.edit_rounded, size: 18, color: Color(0xFFE9D5FF)),
                onTap: () => _openEditor(quizId: (problem['quiz_id'] ?? '').toString()),
              ),
            if (_problems.length > 8)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(
                  'و${_problems.length - 8} سؤال كمان في المحرر.',
                  style: TextStyle(color: Colors.white.withValues(alpha: 0.6), fontSize: 12),
                ),
              ),
          ],
        ]),
      ),
    );
  }

  Widget _editorCard() {
    return Card(
      color: const Color(0xFF21164A),
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            const Icon(Icons.edit_note_rounded, color: Color(0xFFE9D5FF)),
            const SizedBox(width: 12),
            Expanded(
              child: Text('محرر الاختبارات ومفاتيح الإجابة', style: TextStyle(fontWeight: FontWeight.w800)),
            ),
          ]),
          const SizedBox(height: 10),
          Text(
            'عدّل عنوان أي اختبار ووصفه وأسئلته، وحدد الإجابة الصحيحة لأي سؤال. الحفظ يمر على الخادم ويعيد حساب المفاتيح.',
            style: TextStyle(color: Colors.white.withValues(alpha: 0.78), height: 1.45),
          ),
          const SizedBox(height: 12),
          FilledButton.icon(
            onPressed: () => _openEditor(),
            icon: const Icon(Icons.arrow_forward_rounded),
            label: const Text('افتح المحرر'),
          ),
        ]),
      ),
    );
  }

  Widget _notBuiltCard() {
    return Card(
      color: const Color(0xFF151B31),
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Row(children: [
          const Icon(Icons.construction_outlined, color: Color(0xFFE9D5FF)),
          const SizedBox(width: 12),
          Expanded(
            child: Text(
              'لسه مش موجود في التطبيق: إدارة المستخدمين، المتجر والمكافآت، والاشتراكات. دي متاحة على الموقع دلوقتي، وهتتضاف هنا كعمليات Native بعد تثبيت عقود الصلاحيات بتاعة كل عملية.',
              style: TextStyle(color: Colors.white.withValues(alpha: 0.78), height: 1.45),
            ),
          ),
        ]),
      ),
    );
  }
}

class _AdminMetric extends StatelessWidget {
  const _AdminMetric({required this.label, required this.value, required this.icon});

  final String label;
  final int value;
  final IconData icon;

  @override
  Widget build(BuildContext context) => Card(
        color: const Color(0xFF151B31),
        margin: const EdgeInsets.only(bottom: 10),
        child: ListTile(
          minVerticalPadding: 14,
          leading: CircleAvatar(backgroundColor: const Color(0xFF4C1D95), child: Icon(icon, color: const Color(0xFFE9D5FF))),
          title: Text(label),
          trailing: Text('$value', style: const TextStyle(fontSize: 21, fontWeight: FontWeight.w900)),
        ),
      );
}
