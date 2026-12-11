import { describe, expect, it } from 'vitest'
import { CLIENT_STEPS, clientProgress, NODE_TO_CLIENT_STEP } from '../features/create/clientSteps'
import { buildIntakeRequest, EMPTY_FORM, hasErrors, INTAKE_DEFAULTS, MAX_REFERENCES, MIN_DESCRIPTION, normalizeUrl, validateIntake, type IntakeForm } from '../features/create/intake'
import { APP_TEMPLATES, matchesFilter, shuffled } from '../features/create/templates'
import { deriveRunState } from '../features/run/derive'
import { fixtures } from '../fixtures'
import { DEMO_RUN_SCENARIO } from '../fixtures/scenarios/demoRun'

const form = (patch: Partial<IntakeForm>): IntakeForm => ({ ...EMPTY_FORM, ...patch })

describe('modèles de la page « Create »', () => {
  it('19 modèles : 14 Content, 5 eCommerce, identifiants uniques', () => {
    expect(APP_TEMPLATES).toHaveLength(19)
    expect(APP_TEMPLATES.filter((t) => matchesFilter(t, 'content'))).toHaveLength(14)
    expect(APP_TEMPLATES.filter((t) => matchesFilter(t, 'ecommerce'))).toHaveLength(5)
    expect(APP_TEMPLATES.filter((t) => matchesFilter(t, 'all'))).toHaveLength(19)
    expect(new Set(APP_TEMPLATES.map((t) => t.id)).size).toBe(19)
  })

  it('le mélange garde tous les modèles (permutation)', () => {
    let seed = 0.42
    const random = () => (seed = (seed * 9301 + 49297) % 233280 / 233280)
    const result = shuffled(APP_TEMPLATES, random)
    expect(result).toHaveLength(19)
    expect([...result].sort((a, b) => a.id.localeCompare(b.id))).toEqual([...APP_TEMPLATES].sort((a, b) => a.id.localeCompare(b.id)))
    expect(result.map((t) => t.id)).not.toEqual(APP_TEMPLATES.map((t) => t.id))
  })
})

describe('formulaire → project-intake', () => {
  it('normalise les adresses : https ajouté, espaces, protocoles refusés', () => {
    expect(normalizeUrl('  jardins-du-golfe.example ')).toBe('https://jardins-du-golfe.example/')
    expect(normalizeUrl('http://site.example/page')).toBe('http://site.example/page')
    expect(normalizeUrl('javascript:alert(1)')).toBeNull()
    expect(normalizeUrl('ftp://site.example')).toBeNull()
    expect(normalizeUrl('pas une url')).toBeNull()
    expect(normalizeUrl('localhost')).toBeNull()
    expect(normalizeUrl('')).toBeNull()
  })

  it('aucun champ rempli : erreur « au moins un nom ou un lien »', () => {
    const errors = validateIntake(EMPTY_FORM)
    expect(errors.form).toMatch(/au moins un nom, un site web ou un lien/)
    expect(hasErrors(errors)).toBe(true)
  })

  const DESC = 'A seaside hotel with a pool'
  it.each([form({ name: 'Hôtel', description: DESC }), form({ website: 'hotel.example', description: DESC }), form({ references: ['', 'https://facebook.example/hotel'], description: DESC })])(
    'avec la description\u00A0: un nom, un site ou une seule référence suffit',
    (value) => expect(hasErrors(validateIntake(value))).toBe(false),
  )

  it('URL invalides et doublons signalés sous le champ concerné', () => {
    const errors = validateIntake(form({ name: 'X', website: 'pas une url', references: ['https://a.example', 'https://a.example/', 'nope'] }))
    expect(errors.website).toMatch(/adresse web valide/)
    expect(errors.references[0]).toBeUndefined()
    expect(errors.references[1]).toMatch(/déjà dans le formulaire/)
    expect(errors.references[2]).toMatch(/adresse web valide/)
    expect(errors.form).toBeUndefined()
  })

  it('description obligatoire (P10G) : vide, espaces ou trop courte refusée, message clair', () => {
    expect(MIN_DESCRIPTION).toBe(20)
    expect(validateIntake(form({ name: 'X' })).description).toBe('Dites-nous ce que fait votre activité.')
    expect(validateIntake(form({ name: 'X', description: '     ' })).description).toBe('Dites-nous ce que fait votre activité.')
    expect(validateIntake(form({ name: 'X', description: ' A small hotel ' })).description).toBe('Ajoutez un peu plus de détails (20 caractères minimum).')
    expect(validateIntake(form({ name: 'X', description: 'a'.repeat(20) })).description).toBeUndefined()
    expect(hasErrors(validateIntake(form({ name: 'X' })))).toBe(true)
  })

  it('description trop longue (> 4000 caractères, limite du schéma)', () => {
    expect(validateIntake(form({ name: 'X', description: 'a'.repeat(4001) })).description).toMatch(/4\u202F000/)
  })

  it('saisie construite : site web en premier dans urls, valeurs par défaut, sans id ni date', () => {
    const request = buildIntakeRequest(
      form({ name: '  Hôtel  ', description: '', website: 'hotel.example', references: ['https://facebook.example/h', '', 'https://hotel.example/'] }),
    )
    expect(request).toEqual({
      schema_version: '2.0.0',
      entity_name: 'Hôtel',
      description: null,
      urls: ['https://hotel.example/', 'https://facebook.example/h'],
      run_settings: { mode: 'live', autonomy: 'review_before_sync', limits_profile: 'demo' },
    })
    expect(INTAKE_DEFAULTS).toEqual({ mode: 'live', autonomy: 'review_before_sync', limits_profile: 'demo' })
    expect(request).not.toHaveProperty('project_id')
    expect(request).not.toHaveProperty('created_at')
  })

  it('sans site : les références seules remplissent urls (règle anyOf du schéma respectée)', () => {
    const request = buildIntakeRequest(form({ references: ['instagram.example/hotel'] }))
    expect(request.entity_name).toBeNull()
    expect(request.urls).toEqual(['https://instagram.example/hotel'])
  })

  it('au plus 19 références (le site web occupe la 20e place de urls)', () => {
    expect(MAX_REFERENCES).toBe(19)
  })
})

describe('table node → étape client', () => {
  it('chaque node du scénario et de l’architecture est associé à une étape', () => {
    const scenarioNodes = new Set(DEMO_RUN_SCENARIO.map((event) => event.node))
    const architectureNodes = ['mechanical_extraction', 'consolidation', 'gap_filler', 'content_architecture', 'review_dna', 'review_blueprint']
    for (const node of [...scenarioNodes, ...architectureNodes]) expect(NODE_TO_CLIENT_STEP[node], node).toBeDefined()
    const stepIds = CLIENT_STEPS.map((step) => step.id)
    for (const step of Object.values(NODE_TO_CLIENT_STEP)) expect(stepIds).toContain(step)
  })

  it('étapes et phrases à chaque moment du scénario, chiffres issus des événements', () => {
    const upTo = (predicate: (index: number) => boolean) => DEMO_RUN_SCENARIO.filter((_, index) => predicate(index))
    const reviewIndex = DEMO_RUN_SCENARIO.findIndex((event) => event.type === 'review_required')

    const atStart = clientProgress(deriveRunState(upTo((i) => i < 3)), upTo((i) => i < 3))
    expect(atStart.currentIndex).toBe(0)
    expect(atStart.steps[0].status).toBe('active')

    const atReview = upTo((i) => i <= reviewIndex)
    const review = clientProgress(deriveRunState(atReview), atReview, { sectionCount: fixtures.appBlueprint.sections.length })
    expect(review.currentIndex).toBe(3)
    expect(review.waitingReview).toEqual({ reviewId: 'rev_sync1', message: expect.any(String) })
    expect(review.steps.map((step) => step.status)).toEqual(['done', 'done', 'done', 'active', 'pending'])
    const run = deriveRunState(atReview)
    expect(review.steps[1].details).toEqual([
      'Nous avons trouvé votre site et 1 autre source',
      `Nous avons lu ${run.counters.documentsStored} pages`,
      `Nous avons relevé ${run.counters.factsExtracted} informations à votre sujet`,
      'Nous avons écarté 1 source qui ne vous concernait pas',
    ])
    expect(review.steps[2].details).toEqual(['Nous avons choisi vos couleurs et polices', `Nous avons organisé votre app en ${fixtures.appBlueprint.sections.length} rubriques`])
    expect(review.steps[3].details).toEqual(['Votre app est prête à être vérifiée'])

    const done = clientProgress(deriveRunState(DEMO_RUN_SCENARIO), DEMO_RUN_SCENARIO)
    expect(done.completed).toBe(true)
    expect(done.currentIndex).toBe(4)
    expect(done.steps.map((step) => step.status)).toEqual(['done', 'done', 'done', 'done', 'active'])
    expect(done.steps[3].details).toEqual(['Vous avez validé votre app', 'Nous avons fait 2 modifications dans GoodBarber', 'L’aperçu de votre app est prêt'])
    // blueprint non lu : phrase générale, sans chiffre inventé
    expect(done.steps[2].details).toContain('Nous avons organisé votre app en rubriques')
  })

  it('aucun terme technique dans les phrases du client', () => {
    const done = clientProgress(deriveRunState(DEMO_RUN_SCENARIO), DEMO_RUN_SCENARIO, { sectionCount: 4 })
    const text = done.steps.flatMap((step) => [step.label, step.headline, ...step.details]).join(' ')
    expect(text).not.toMatch(/node|artifact|artefact|SSE|blueprint|run_|src_|doc_|sync|LLM|schema/i)
  })

  it('run_failed sans node_failed : l’étape la plus avancée passe en échec', () => {
    const events = [
      ...DEMO_RUN_SCENARIO.slice(0, 10),
      { ...DEMO_RUN_SCENARIO[10], seq: 11, type: 'run_failed' as const, node: 'crawl', message: 'Échec' },
    ]
    const progress = clientProgress(deriveRunState(events), events)
    expect(progress.failed).toBe(true)
    expect(progress.steps[1].status).toBe('failed')
  })
})
