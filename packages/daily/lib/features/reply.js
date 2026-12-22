/** One place to say in which language and at what length the agent answers. */
const LANGUAGES = { zh: 'Simplified Chinese', en: 'English', ja: 'Japanese', ko: 'Korean', es: 'Spanish', fr: 'French', de: 'German', ru: 'Russian', pt: 'Portuguese' }

export function replyText(language, length) {
  const wanted = language === 'auto' ? undefined : LANGUAGES[language] ?? language
  return [
    ...wanted ? [`Write your replies to the user in ${wanted}, whatever language the files and tools use. Keep code, commands, file names and quotations as they are. If the user asks for another language in a message, follow that message.`] : [],
    ...length === 'short' ? ['The user wants short replies: the answer first, in a few sentences, without a recap. Do the work itself just as thoroughly, and still mention problems and anything left undone.'] : [],
    ...length === 'detailed' ? ['The user wants detailed replies: explain your reasoning, the steps and the alternatives you considered.'] : [],
  ].join('\n')
}

export function start(ctx, env) {
  const fibers = new Map()
  const add = (agent) => {
    if (fibers.has(agent.id)) return
    fibers.set(agent.id, agent.ctx.inject(['systemPrompt'], (scoped) => {
      scoped.systemPrompt.context({ name: 'crossover:reply', order: 160, interpolate: false, text: () => replyText(env.get('language'), env.get('length')) })
    }))
  }
  // A subagent reports to the agent that started it, not to the user.
  const wanted = agent => !(agent.session.header.delegationDepth > 0)
  ctx.on('agent/created', ({ agent }) => { if (wanted(agent)) add(agent) })
  ctx.on('agent/disposed', ({ agent }) => { fibers.delete(agent.id) })
  ctx.effect(() => {
    for (const agent of ctx.agents.list()) if (wanted(agent)) add(agent)
    return () => { for (const fiber of fibers.values()) void fiber?.dispose(); fibers.clear() }
  }, 'reply preferences')
}
