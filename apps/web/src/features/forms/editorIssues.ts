import type { Issue } from '../../api'
import type { DraftContent } from './api'
import { limits } from './api'

export const optionTarget = (questionId: string, optionId: string) => `option-${questionId}-${optionId}`

function messageForIssue(code: string, property: string | undefined, target: string) {
  if (code === 'required') return target === 'title' ? 'Введите название формы.' : 'Заполните это поле.'
  if (code === 'duplicate_label') return 'У вариантов ответа должны быть разные подписи.'
  if (code === 'too_small' && target === 'add-question') return 'Добавьте хотя бы один вопрос.'
  if (code === 'too_small' && target.startsWith('add-')) return 'Добавьте хотя бы два варианта ответа.'
  if (code === 'too_big' && target === 'add-question') return `Максимум ${limits.fields} вопросов.`
  if (code === 'too_big' && target.startsWith('add-')) return `Максимум ${limits.options} вариантов.`
  if ((code === 'too_big' || code === 'custom') && target === 'title') {
    return `Проверьте текст названия. Допустимая длина — до ${limits.title} символов.`
  }
  if ((code === 'too_big' || code === 'custom') && property === 'label') {
    const limit = target.startsWith('option-') ? limits.option : limits.label
    return `Проверьте текст. Допустимая длина — до ${limit} символов.`
  }
  return 'Проверьте значение.'
}

export function mapEditorIssues(issues: Issue[], snapshot: DraftContent) {
  const messages: Record<string, string> = {}
  for (const { path, code } of issues) {
    if (path === 'title' || path === 'fields') {
      const id = path === 'title' ? 'title' : 'add-question'
      messages[id] ??= messageForIssue(code, undefined, id)
      continue
    }
    const [scope, fieldIndex, property, optionIndex, optionProperty] = path.split('.')
    if (scope !== 'fields' || fieldIndex === undefined) continue
    const field = snapshot.fields[Number(fieldIndex)]
    if (!field) continue

    let id = `question-${field.id}`
    if (property === 'type' || property === 'required') {
      id = `${property}-${field.id}`
    } else if (property === 'options' && field.type === 'single_choice') {
      const option = optionIndex === undefined ? undefined : field.options[Number(optionIndex)]
      id = option ? optionTarget(field.id, option.id) : `add-${field.id}`
    }
    messages[id] ??= messageForIssue(code, optionProperty ?? property, id)
  }
  return messages
}
