import type { Question } from '../forms/api'
import type { Submission } from './api'

const percent = new Intl.NumberFormat('ru-RU', { style: 'percent', maximumFractionDigits: 1 })

function summarize(fields: Question[], items: Submission[]) {
  const questions = fields.map(field => ({
    field,
    answered: 0,
    choices: new Map(field.type === 'single_choice' ? field.options.map(option => [option.id, 0]) : []),
  }))
  let complete = 0
  let filled = 0

  for (const item of items) {
    let answered = 0
    for (const question of questions) {
      const value = item.answers[question.field.id]
      if (!value) continue
      if (question.field.type === 'single_choice') {
        const previous = question.choices.get(value)
        if (previous === undefined) continue
        question.choices.set(value, previous + 1)
      }
      question.answered++
      answered++
    }
    filled += answered
    if (fields.length && answered === fields.length) complete++
  }
  return { questions, complete, filled }
}

export function ResponseDashboard({ fields, items }: { fields: Question[]; items: Submission[] }) {
  const { questions, complete, filled } = summarize(fields, items)
  const total = items.length
  const cells = total * fields.length

  return (
    <section className="response-dashboard" aria-labelledby="summary-title">
      <div className="summary-heading">
        <h2 id="summary-title">Сводка</h2>
        {total > 0 && <a href="#response-details">К отдельным ответам ↓</a>}
      </div>
      <dl className="response-metrics">
        <div><dt>Всего отправок</dt><dd>{total}</dd></div>
        <div><dt>Отправок без пропусков</dt><dd>{complete}</dd></div>
        <div><dt>Заполнено полей</dt><dd>{cells ? percent.format(filled / cells) : '—'}</dd></div>
      </dl>
      {total > 0 && questions.length > 0 && (
        <div className="question-breakdown">
          <h3>По вопросам</h3>
          {questions.map(({ field, answered, choices }) => (
            <div className="question-summary" key={field.id}>
              <h4>{field.label}</h4>
              <p>Ответили {answered} из {total} · Пропустили {total - answered}</p>
              {field.type === 'single_choice' && answered > 0 && (
                <>
                  <p className="distribution-caption">Доля среди ответивших на вопрос</p>
                  <ul className="choice-distribution">
                    {field.options.map(option => {
                      const count = choices.get(option.id) ?? 0
                      return (
                        <li key={option.id}>
                          <span>{option.label}</span>
                          <span>{count} · {percent.format(count / answered)}</span>
                          <meter aria-hidden="true" min={0} max={answered} value={count} />
                        </li>
                      )
                    })}
                  </ul>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
