import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeftIcon, ArrowRightIcon, BookOpenIcon, EyeIcon } from '../icons'
import GuideMarkdown from './GuideMarkdown'
import '../../styles/interview-practice.css'

interface InterviewQuestion { id: string; category: string; title: string; answer: string }

export function extractInterviewQuestions(content: string): InterviewQuestion[] {
  // 正文是题目与答案的唯一来源；忽略代码块中的示例标题。
  const lines = content.split('\n')
  const questions: InterviewQuestion[] = []
  let fenced = false
  let active: InterviewQuestion | null = null
  for (const line of lines) {
    if (line.startsWith('```')) fenced = !fenced
    if (!fenced && /^#{2,4} /.test(line)) {
      if (active) { active.answer = active.answer.trim(); questions.push(active); active = null }
      const match = /^#### (Q\d{2})｜([^｜]+)｜(.+)$/.exec(line)
      if (match) active = { id: match[1], category: match[2], title: match[3], answer: '' }
    } else if (active) active.answer += `${line}\n`
  }
  if (active) { active.answer = active.answer.trim(); questions.push(active) }
  return questions
}

export default function InterviewPractice({ content }: { content: string }) {
  const questions = useMemo(() => extractInterviewQuestions(content), [content])
  const [category, setCategory] = useState('全部主题')
  const [selected, setSelected] = useState('Q01')
  const [revealed, setRevealed] = useState(false)
  const [notes, setNotes] = useState<Record<string, string>>({})
  const categories = ['全部主题', ...new Set(questions.map(question => question.category))]
  const filtered = questions.filter(question => category === '全部主题' || question.category === category)
  const question = filtered.find(question => question.id === selected) ?? filtered[0]
  if (!question) return null
  const index = filtered.indexOf(question)
  const choose = (id: string) => { setSelected(id); setRevealed(false) }

  return <section className="interview-practice" aria-labelledby="interview-practice-title">
    <div className="ip-heading"><div><span>PROJECT REVIEW · 基于当前代码</span><h2 id="interview-practice-title">先讲清楚，再展开答案。</h2><p>{questions.length} 道技术追问，从设计理由讲到失败分支与验证证据。</p></div><BookOpenIcon /></div>
    <div className="ip-controls"><label>按主题练习<select value={category} onChange={event => { setCategory(event.target.value); setRevealed(false) }}>{categories.map(item => <option key={item}>{item}</option>)}</select></label><label>选择问题<select value={question.id} onChange={event => choose(event.target.value)}>{filtered.map(item => <option key={item.id} value={item.id}>{item.id} · {item.title}</option>)}</select></label></div>
    <div className="ip-question" aria-live="polite"><span>{question.id} / {question.category}</span><h3>{question.title}</h3><div className="ip-answer-route" aria-label="回答组织顺序"><span>为什么这样做</span><ArrowRightIcon /><span>机制是什么</span><ArrowRightIcon /><span>拿什么验证</span><ArrowRightIcon /><span>边界在哪里</span></div></div>
    <label className="ip-notes">先写下你的回答要点<textarea rows={3} value={notes[question.id] ?? ''} onChange={event => setNotes(previous => ({ ...previous, [question.id]: event.target.value }))} placeholder="尝试用一个具体场景、一个机制和一项证据回答。" /><small>要点只保留在当前页面内存中，刷新后清空；此处不调用模型或自动评分。</small></label>
    <div className="ip-actions"><button type="button" className="ip-reveal" aria-expanded={revealed} aria-controls="interview-reference-answer" onClick={() => setRevealed(value => !value)}><EyeIcon />{revealed ? '收起参考回答' : '展开参考回答'}</button><div><button type="button" aria-label="上一道面试题" disabled={index === 0} onClick={() => choose(filtered[index - 1].id)}><ArrowLeftIcon /></button><span>{index + 1} / {filtered.length}</span><button type="button" aria-label="下一道面试题" disabled={index === filtered.length - 1} onClick={() => choose(filtered[index + 1].id)}><ArrowRightIcon /></button></div></div>
    <div id="interview-reference-answer" hidden={!revealed}>{revealed && <div className="ip-reference guide-article"><GuideMarkdown content={question.answer} /><Link className="ip-source" to={`/guide/project-story#interview-${question.id.toLowerCase()}`}>在正文中查看这道题 <ArrowRightIcon /></Link></div>}</div>
  </section>
}
