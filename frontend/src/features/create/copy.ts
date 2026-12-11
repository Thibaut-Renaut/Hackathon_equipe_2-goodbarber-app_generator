/**
 * Textes de /generate (P10J) : tous les textes visibles et invisibles (aria-label, alt, annonces) de la page,
 * regroupés ici. Pas de bibliothèque d'internationalisation : l'interface n'existe qu'en français.
 *
 * Typographie française : les textes s'écrivent avec des espaces ordinaires ; `frTypography` (appliquée à tout
 * l'objet COPY, fonctions comprises) met une espace insécable avant « : », une espace fine insécable avant
 * « ? », « ! » et « ; », et des espaces insécables dans les guillemets « ». Nombres : `formatNumber` (fr-FR).
 *
 * Les données du site (nom, rubriques, domaines, citations) ne passent jamais par ici : elles gardent leur langue.
 */

const NBSP = ' '
const NNBSP = ' '

/** Espaces insécables de la typographie française dans un texte. */
export function frenchSpacing(text: string): string {
  return text
    .replace(/ ([?!;])/g, `${NNBSP}$1`)
    .replace(/ :(?=\s|$)/g, `${NBSP}:`)
    .replace(/« /g, `«${NBSP}`)
    .replace(/ »/g, `${NBSP}»`)
}

type Typo<T> = T extends string
  ? string
  : T extends (...args: infer A) => infer R
    ? (...args: A) => Typo<R>
    : T extends readonly (infer U)[]
      ? readonly Typo<U>[]
      : T extends object
        ? { readonly [K in keyof T]: Typo<T[K]> }
        : T

/** Applique `frenchSpacing` à tous les textes d'un objet (chaînes, tableaux, résultats des fonctions). */
function frTypography<T>(value: T): Typo<T> {
  if (typeof value === 'string') return frenchSpacing(value) as Typo<T>
  if (typeof value === 'function') return ((...args: unknown[]) => frTypography((value as (...a: unknown[]) => unknown)(...args))) as Typo<T>
  if (Array.isArray(value)) return Object.freeze(value.map(frTypography)) as Typo<T>
  if (value && typeof value === 'object') {
    return Object.freeze(Object.fromEntries(Object.entries(value).map(([key, item]) => [key, frTypography(item)]))) as Typo<T>
  }
  return value as Typo<T>
}

const numberFormat = new Intl.NumberFormat('fr-FR')
const usdFormat = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'USD' })

/** Nombre au format français (espace fine insécable pour les milliers, virgule décimale). */
export const formatNumber = (value: number) => numberFormat.format(value)
/** Montant en dollars au format français (« 0,18 $US »). */
export const formatUsd = (value: number) => usdFormat.format(value)
/** « 1 page », « 2 pages », « 1 047 informations ». */
export const plural = (count: number, one: string, many = `${one}s`) => `${formatNumber(count)} ${count === 1 ? one : many}`

const RAW = {
  /** En-tête de la page. */
  header: {
    demoBadge: 'Données de démo',
    back: '← Retour aux modèles',
    loadingRecording: 'Chargement de la génération enregistrée…',
    recordingError: 'La génération enregistrée n’a pas pu être chargée.',
  },

  /** Formulaire en une question à la fois. */
  form: {
    steps: {
      name: {
        title: 'Comment s’appelle votre app ?',
        label: 'Nom',
        placeholders: ['Corsica Ferries', 'Le Petit Café', 'Hôtel Les Jardins du Golfe', 'Yoga Studio Ajaccio'],
      },
      description: {
        title: 'Parlez-nous de votre activité',
        label: 'Description',
        placeholders: ['Une compagnie de ferries entre la Corse et le continent', 'Un café familial, gâteaux maison et brunch', 'Un hôtel en bord de mer avec piscine et restaurant'],
      },
      website: {
        title: 'Où vous trouver en ligne ?',
        label: 'Site web',
        placeholders: ['corsica-ferries.fr', 'lepetitcafe.com', 'www.votre-activite.fr'],
        hint: 'Facultatif : appuyez sur Entrée pour passer.',
      },
      links: {
        title: 'D’autres liens ?',
        label: 'Autres liens',
        placeholders: ['instagram.com/votreactivite', 'facebook.com/votrepage', 'data.gouv.fr/datasets/…'],
        hint: 'Réseaux sociaux, annuaires, données ouvertes. Appuyez sur Entrée après chaque lien.',
      },
    },
    recapTitle: 'Prêt à créer votre app ?',
    recapAnnouncement: (title: string) => `Vérifiez vos réponses : ${title}`,
    recapList: 'Vos réponses',
    recapRow: (label: string, value: string) => `${label} : ${value}. Modifier`,
    recapEdit: 'Modifier',
    recapNone: 'Aucun',
    stepAnnouncement: (index: number, total: number, title: string) => `Étape ${index} sur ${total} : ${title}`,
    dotsLabel: 'Étapes du formulaire',
    dotStep: (index: number, label: string) => `Étape ${index} : ${label}`,
    dotRecap: 'Vérifier vos réponses',
    back: '← Retour',
    skip: 'Passer →',
    continue: 'Continuer →',
    nextQuestion: 'Question suivante',
    addLink: 'Ajouter ce lien',
    linksAdded: 'Liens ajoutés',
    removeLink: (link: string) => `Retirer ${link}`,
    linksKeyboardHint:
      'Appuyez sur Entrée ou sur la virgule pour ajouter un lien. Entrée dans le champ vide pour continuer, Retour arrière dans le champ vide pour retirer le dernier lien.',
    create: 'Créer mon app',
    launching: 'Lancement…',
    errors: {
      nameRequired: 'Indiquez le nom de votre app ou de votre activité.',
      invalidUrl: 'Saisissez une adresse web valide.',
      duplicateLink: 'Ce lien est déjà dans le formulaire.',
      descriptionRequired: 'Dites-nous ce que fait votre activité.',
      descriptionTooShort: (min: number) => `Ajoutez un peu plus de détails (${min} caractères minimum).`,
      descriptionTooLong: (max: number) => `La description doit faire moins de ${formatNumber(max)} caractères.`,
      nothingGiven: 'Indiquez au moins un nom, un site web ou un lien.',
      tooManyLinks: (max: number) => `Vous pouvez ajouter jusqu’à ${max} liens.`,
    },
    launchErrors: {
      notFound: 'La génération automatique n’est pas encore disponible sur ce serveur.',
      unreachable: 'Notre service est injoignable. Vérifiez votre connexion.',
      other: 'La génération n’a pas pu démarrer. Réessayez.',
    },
  },

  /** Étapes client (barre de points, avancement). */
  steps: {
    labels: { info: 'Vos infos', research: 'Recherche', design: 'Design', building: 'Construction', ready: 'Prête' },
    headlines: {
      info: { pending: 'Dites-nous qui vous êtes', active: 'Nous lisons vos informations…', done: 'Nous avons vos informations', failed: 'Nous n’avons pas pu lire vos informations' },
      research: { pending: 'Nous allons vous chercher en ligne', active: 'Nous vous cherchons en ligne…', done: 'Nous vous avons cherché en ligne', failed: 'Nous n’avons pas pu terminer la recherche en ligne' },
      design: { pending: 'Nous allons concevoir votre app', active: 'Nous concevons votre app…', done: 'Nous avons conçu votre app', failed: 'Nous n’avons pas pu terminer la conception de votre app' },
      building: {
        pending: 'Nous allons construire votre app dans GoodBarber',
        active: 'Nous construisons votre app dans GoodBarber…',
        waiting: 'En attente de votre validation',
        done: 'Nous avons construit votre app dans GoodBarber',
        failed: 'Nous n’avons pas pu terminer la construction de votre app',
      },
      ready: { pending: 'Votre app sera prête', active: 'Votre app a été créée dans GoodBarber', done: 'Votre app est prête', failed: 'Votre app n’est pas prête' },
    },
    details: {
      siteFound: 'Nous avons trouvé votre site',
      siteAndOthers: (others: number) => `Nous avons trouvé votre site et ${plural(others, 'autre source', 'autres sources')}`,
      sourcesFound: (count: number) => `Nous avons trouvé ${plural(count, 'source')} à votre sujet`,
      pagesRead: (count: number) => `Nous avons lu ${plural(count, 'page')}`,
      factsNoted: (count: number) => `Nous avons relevé ${plural(count, 'information')} à votre sujet`,
      /** Début commun des phrases ci-dessous (la scène les reconnaît à ce début). */
      rejectedPrefix: 'Nous avons écarté',
      changesPrefix: 'Nous avons fait',
      sourcesRejected: (count: number) => `Nous avons écarté ${plural(count, 'source')} qui ne ${count === 1 ? 'vous concernait' : 'vous concernaient'} pas`,
      brandChosen: 'Nous avons choisi vos couleurs et polices',
      sectionsPlanned: (count: number) => `Nous avons organisé votre app en ${plural(count, 'rubrique')}`,
      sectionsPlannedNoCount: 'Nous avons organisé votre app en rubriques',
      readyForReview: 'Votre app est prête à être vérifiée',
      approved: 'Vous avez validé votre app',
      changesMade: (count: number) => `Nous avons fait ${plural(count, 'modification')} dans GoodBarber`,
      previewReady: 'L’aperçu de votre app est prêt',
    },
    sceneStep: (index: number, total: number, label: string, failed: boolean) => `Étape ${index} sur ${total} : ${label}${failed ? ' (arrêtée)' : ''}`,
  },

  /** Phrases de la scène animée. */
  scene: {
    label: 'Création de votre app',
    headlines: {
      info: 'Nous faisons connaissance',
      research: 'Nous vous cherchons en ligne',
      design: 'Nous concevons votre app',
      building: 'Nous la construisons dans GoodBarber',
      review: 'Découvrez votre app',
      ready: 'Votre app est prête',
      failed: 'Un problème est survenu',
    },
    secondary: {
      info: 'Nous lisons vos réponses',
      research: 'Nous cherchons votre activité sur le web',
      design: 'Nous choisissons vos couleurs, polices et rubriques',
      building: 'Nous préparons vos rubriques',
      review: 'Rien n’est créé dans GoodBarber sans votre accord',
      readyDemo: 'Ceci est un exemple : aucune app réelle n’a été créée',
      readyWithPreview: 'Elle a été créée dans GoodBarber',
      readyNoPreview: 'Elle a été créée dans GoodBarber. Le lien d’aperçu n’est pas encore disponible',
      failed: 'Nous n’avons pas pu terminer votre app. Rien n’a été publié',
    },
    partial: { headline: 'Résumé partiel', secondary: 'Cet enregistrement s’arrête avant la construction de l’app' },
    recorded: (name: string | null) => `Génération enregistrée pour ${name ?? 'cette app'}`,
    sourceChipFallback: 'Une source à votre sujet',
    /** Pastilles de sources (sans domaine lisible) : type de la source. */
    sourceChipTypes: {
      official_website: 'Votre site web',
      open_data: 'Données ouvertes',
      social: 'Réseaux sociaux',
      social_media: 'Réseaux sociaux',
      directory: 'Annuaire',
      press: 'Presse',
      review_site: 'Avis',
    } as Record<string, string>,
    longWait: 'Cela peut prendre quelques minutes. La construction continue, vous pouvez laisser cet onglet ouvert.',
    font: 'Police',
    openApp: 'Ouvrir mon app dans GoodBarber',
    noPreviewInRecording: 'Lien d’aperçu absent de cet enregistrement',
    previewNotYet: 'Le lien d’aperçu n’est pas encore disponible',
    replayAssembly: 'Revoir l’assemblage',
    howItWasBuilt: 'Voir comment elle a été construite',
    tryAgain: 'Réessayer',
    whatHappened: 'Voir ce qui s’est passé',
    review: {
      title: 'Votre app est prête à être vérifiée',
      text: 'Regardez le téléphone, puis dites-nous si elle vous convient.',
      approve: 'C’est bon',
      sending: 'Envoi…',
      error: 'Votre réponse n’a pas pu être envoyée. Réessayez.',
    },
  },

  /** Lignes du journal en direct et chronomètre d'étape. */
  log: {
    artifacts: {
      brand_design: 'Choix de vos couleurs',
      business_dna: 'Compréhension de votre activité',
      mobile_strategy: 'Plan de votre app',
      content_package: 'Rédaction de vos contenus',
    },
    stages: {
      intake: 'Lecture de vos réponses',
      goodbarber_capabilities: 'Vérification de GoodBarber',
      source_discovery: 'Recherche en ligne',
      crawl_plan: 'Choix des pages à lire',
      crawl: 'Lecture de vos pages',
      mechanical_extraction: 'Extraction des détails',
      brand_extraction: 'Choix de vos couleurs',
      semantic_extraction: 'Extraction des détails',
      consolidation: 'Tri des détails',
      gap_filler: 'Comblement des manques',
      business_dna: 'Compréhension de votre activité',
      mobile_strategy: 'Plan de votre app',
      content_architecture: 'Organisation de vos contenus',
      app_architect: 'Conception de votre app',
      sync_planner: 'Préparation des modifications',
      goodbarber_sync: 'Construction dans GoodBarber',
      qa: 'Contrôle qualité',
      report: 'Finalisation',
    },
    start: 'Démarrage',
    firstSource: (domain: string | null) => (domain ? `${domain} trouvé` : 'Première source trouvée'),
    sources: (count: number) => plural(count, 'source trouvée', 'sources trouvées'),
    firstPage: (domain: string | null) => (domain ? `Lecture de ${domain}` : 'Lecture de vos pages'),
    pages: (count: number) => plural(count, 'page lue', 'pages lues'),
    factsTotal: (count: number) => plural(count, 'information relevée', 'informations relevées'),
    factsGaps: 'Comblement des manques',
    facts: 'Lecture des détails',
    sectionsPlanned: (count: number | null | undefined) => (count ? plural(count, 'rubrique prévue', 'rubriques prévues') : 'Rubriques prévues'),
    quality: (score: number) => `Score qualité : ${formatNumber(score)}/100`,
    changesPrepared: (count: number) => plural(count, 'modification préparée', 'modifications préparées'),
    waitingReview: 'En attente de validation',
    approved: 'Validé',
    reviewed: 'Vérifié',
    previewCaptured: 'Aperçu capturé',
    done: 'Terminé',
    stopped: 'Arrêté',
    syncColors: 'Couleurs appliquées',
    syncFont: (font: string | null) => (font ? `Police : ${font}` : 'Polices appliquées'),
    syncMenu: 'Menu en place',
    syncName: 'Nom de votre app',
    syncSection: (name: string | null | undefined) => (name ? `Rubrique ${name} créée` : 'Rubrique créée'),
    syncContents: (count: number) => plural(count, 'page ajoutée', 'pages ajoutées'),
    syncDesign: 'Réglage du design',
    syncOther: 'Mise à jour GoodBarber',
  },

  /** Assemblage de l'app (pastilles de sources, résumé pour les lecteurs d'écran). */
  assembly: {
    sourceTypes: {
      official_website: 'Site web',
      social_profile: 'Réseaux sociaux',
      directory: 'Annuaire',
      press: 'Presse',
      review_platform: 'Avis',
      marketplace: 'Place de marché',
      booking_platform: 'Réservation',
      open_data: 'Données ouvertes',
      public_registry: 'Registre public',
      partner: 'Partenaire',
    } as Record<string, string>,
    sourcesFound: (count: number) => plural(count, 'source trouvée', 'sources trouvées'),
    colorsAndFont: 'Couleurs et police appliquées',
    colors: 'Couleurs appliquées',
    sections: 'Vos rubriques',
  },

  /** Vue finale : scores, accessibilité, sources, points à relire, détails. */
  final: {
    readiness: 'Score de préparation',
    loading: 'Chargement…',
    notYet: 'Pas encore calculé',
    readinessCaption: 'Moyenne pondérée des contrôles qualité automatiques.',
    byAxis: 'Détail par domaine',
    score: (score: number) => `${formatNumber(score)}/100`,
    axes: {
      visual_identity: 'Identité visuelle',
      section_structure: 'Structure des rubriques',
      content_quality: 'Qualité des contenus',
      information_reliability: 'Fiabilité des informations',
      navigation: 'Navigation',
    } as Record<string, string>,
    accessibility: 'Accessibilité',
    accessibilityCaption: 'Couleurs du texte et des fonds du thème de l’app.',
    accessibilityDetails: 'Détails de l’accessibilité',
    contrastList: 'Contrôles de contraste',
    contrastPair: (ratio: number, passes: boolean) => `${formatNumber(ratio)}:1 · ${passes ? 'conforme AA' : 'non conforme AA'}`,
    contrastCheck: (axis: string) => `Contrôle ${axis}`,
    failed: 'Échec · ',
    siteStatement: (domain: string) => `Déclaration du site (${domain}) · `,
    contrastSummary: (passing: number, total: number) => `${passing}/${total} contrôles de contraste conformes WCAG AA`,
    contrastPasses: 'Contraste conforme WCAG AA',
    contrastFails: 'Contraste non conforme WCAG AA',
    sourcesTitle: 'Sources utilisées',
    moreSources: (count: number) => `${plural(count, 'autre source', 'autres sources')}`,
    sourceLink: (label: string) => `${label} (s’ouvre dans un nouvel onglet)`,
    beforePublishing: 'Avant de publier',
    toProvide: 'Informations à fournir',
    toFix: 'À corriger avant de publier',
    showLess: 'Afficher moins',
    showMore: 'Afficher plus',
    moreRows: (count: number) => `+${formatNumber(count)} de plus`,
    draftToReview: (title: string) => `Brouillon à relire · ${title}`,
    /** Statut d'une opération GoodBarber non aboutie (points à relire). */
    operationStatus: { failed: 'opération en échec', skipped: 'opération ignorée', rolled_back_manually: 'opération annulée à la main' } as Record<string, string>,
    captions: {
      qualifiedSources: (count: number) => plural(count, 'source qualifiée', 'sources qualifiées'),
      facts: (count: number) => plural(count, 'information'),
      sectionsCreated: (count: number) => plural(count, 'rubrique créée', 'rubriques créées'),
      sectionsDesigned: (count: number) => plural(count, 'rubrique conçue', 'rubriques conçues'),
      operations: (count: number) => plural(count, 'opération'),
      duration: (minutes: number, seconds: number) => `${minutes} min ${seconds} s`,
    },
    details: 'Détails de la génération',
    detailRows: {
      sectionsDesigned: 'Rubriques conçues',
      verified: 'Opérations vérifiées',
      failed: 'Opérations en échec',
      skipped: 'Opérations ignorées',
      pendingCheck: 'En attente de vérification',
      totalCost: 'Coût total',
      aiCost: 'Coût IA',
      captures: 'Captures de l’aperçu',
    },
    suggestions: 'Améliorations suggérées',
    openCapture: (index: number) => `Ouvrir la capture ${index}`,
    qrCode: 'QR code qui ouvre votre app',
  },

  /** « Prévenez-moi » par e-mail. */
  email: {
    prompt: 'Laissez votre e-mail, nous vous préviendrons quand votre app sera prête.',
    submit: 'Me prévenir',
    sending: 'Envoi…',
    sent: 'C’est noté, nous vous écrirons dès qu’elle sera prête.',
    invalid: 'Saisissez une adresse e-mail valide.',
    error: 'Votre adresse n’a pas pu être enregistrée. Réessayez.',
    hint: 'Utilisé uniquement pour cet envoi.',
  },
}

/** Tous les textes de /generate, avec la typographie française appliquée. */
export const COPY = frTypography(RAW)
