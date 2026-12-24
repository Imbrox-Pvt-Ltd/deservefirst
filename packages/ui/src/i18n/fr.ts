/**
 * UI · i18n/fr.ts
 * The second locale — now complete but for one recorded exception.
 *
 * It began as a deliberately PARTIAL catalogue, there to prove the fallback
 * chain with something real rather than with a test double. That framing has
 * stopped being true and the header should not keep claiming it: 1295 of the
 * admin's 1296 keys are French, and the one that is not is named in
 * `apps/web/tests/i18n.test.mjs` with the reason it was left.
 *
 * The reason the gap closed late is worth keeping. A missing French key is
 * INVISIBLE: the chain resolves `fr → en`, so a French merchant reads an English
 * sentence on a French screen and nothing is logged — the fallback is silent by
 * design, which is the property that makes a partial catalogue safe to ship and
 * also the property that hides an incomplete one. It took a key-set diff of the
 * two catalogues, not a screen or a translator call, to find the 130.
 *
 * What is NOT here is as deliberate as what is. Machine-to-machine replies, the
 * brand lockup and a tenant's own sample values stay English by recorded
 * decision, and this file is not where that gets reopened.
 * Layer: ui.
 */

import type { Catalogue } from './translate';

export const FR: Catalogue = {
  'list.filters.clear': 'Effacer les filtres',
  'orders.filters.payment': 'Statut du paiement',
  'orders.filters.payment.paid': 'Payée',
  'organization.users.remove': 'Retirer',
  'organization.roles.title': 'Rôles',
  'organization.roles.create': 'Créer un rôle',
  'organization.roles.delete': 'Supprimer',
  'organization.roles.builtIn': 'Intégré',
  'richtext.toolbar': 'Mise en forme',
  'richtext.placeholder': 'Écrivez votre texte…',
  'richtext.style': 'Style de texte',
  'richtext.style.p': 'Paragraphe',
  'richtext.style.h1': 'Titre 1',
  'richtext.style.h2': 'Titre 2',
  'richtext.style.h3': 'Titre 3',
  'richtext.style.h4': 'Titre 4',
  'richtext.style.h5': 'Titre 5',
  'richtext.style.h6': 'Titre 6',
  'richtext.style.pre': 'Bloc de code',
  'richtext.group.format': 'Mise en forme du texte',
  'richtext.group.align': 'Alignement',
  'richtext.group.lists': 'Listes et retraits',
  'richtext.group.insert': 'Insertion',
  'richtext.group.edit': 'Effacer et annuler',
  'richtext.group.table': 'Tableau',
  'richtext.group.image': 'Image',
  'richtext.bold': 'Gras',
  'richtext.italic': 'Italique',
  'richtext.underline': 'Souligné',
  'richtext.color': 'Couleur du texte',
  'richtext.background-color': 'Couleur d’arrière-plan',
  'richtext.color.use': 'Utiliser la couleur {value}',
  'richtext.color.custom': 'Couleur personnalisée',
  'richtext.color.none': 'Par défaut',
  'richtext.align.left': 'Aligner à gauche',
  'richtext.align.center': 'Centrer',
  'richtext.align.right': 'Aligner à droite',
  'richtext.align.justify': 'Justifier',
  'richtext.ul': 'Liste à puces',
  'richtext.ol': 'Liste numérotée',
  'richtext.indent': 'Augmenter le retrait',
  'richtext.outdent': 'Diminuer le retrait',
  'richtext.quote': 'Citation',
  'richtext.link': 'Lien',
  'richtext.image': 'Insérer une image',
  'richtext.video': 'Vidéo',
  'richtext.table': 'Insérer un tableau',
  'richtext.clear': 'Effacer la mise en forme',
  'richtext.undo': 'Annuler',
  'richtext.redo': 'Rétablir',
  'richtext.source': 'Modifier le HTML',
  'richtext.insert': 'Insérer',
  'richtext.apply': 'Appliquer',
  'richtext.cancel': 'Annuler',
  'richtext.link.add': 'Ajouter un lien',
  'richtext.link.edit': 'Modifier le lien',
  'richtext.link.remove': 'Supprimer le lien',
  'richtext.link.address': 'Adresse du lien',
  'richtext.link.text': 'Texte à afficher',
  'richtext.link.newTab': 'Ouvrir dans un nouvel onglet',
  'richtext.link.help': 'Une adresse web, une adresse e-mail ou un chemin de cette boutique, comme /pages/about.',
  'richtext.link.invalid': 'Saisissez une adresse web, une adresse e-mail ou un chemin de cette boutique.',
  'richtext.video.add': 'Ajouter une vidéo',
  'richtext.video.named': 'Vidéo : {title}',
  'richtext.video.address': 'Adresse de la vidéo',
  'richtext.video.help': 'Collez un lien YouTube ou Vimeo, ou son code d’intégration.',
  'richtext.video.invalid': 'Ce n’est pas une vidéo YouTube ou Vimeo.',
  'richtext.video.title': 'Titre',
  'richtext.video.title.help': 'Lu à voix haute aux personnes qui ne voient pas la vidéo.',
  'richtext.video.file.choose': 'Choisir dans Fichiers',
  'richtext.video.file.remove': 'Utiliser une autre vidéo',
  'richtext.video.file.unplayable': 'Ce navigateur ne peut pas lire la vidéo : certains lecteurs ne la verront pas. Un fichier MP4 est lu presque partout.',
  'richtext.video.cover.add': 'Ajouter une image de couverture',
  'richtext.video.cover.change': 'Changer l’image de couverture',
  'richtext.video.cover.remove': 'Retirer l’image de couverture',
  'richtext.image.hint': 'Texte alternatif, taille et alignement. Vous pouvez aussi double-cliquer sur l’image.',
  'richtext.image.edit': 'Détails de l’image',
  'richtext.image.remove': 'Supprimer l’image',
  'richtext.image.alt': 'Texte alternatif',
  'richtext.image.alt.help': 'Décrivez l’image pour les personnes qui ne la voient pas.',
  'richtext.image.width': 'Largeur en pixels',
  'richtext.image.width.help': 'Laissez vide pour garder la taille d’origine.',
  'richtext.image.width.invalid': 'Saisissez un nombre entier jusqu’à 9999.',
  'richtext.table.rows': 'Lignes',
  'richtext.table.columns': 'Colonnes',
  'richtext.table.header': 'La première ligne est un en-tête',
  'richtext.table.range': 'Saisissez un nombre de 1 à {max}.',
  'richtext.table.rowAfter': 'Ajouter une ligne',
  'richtext.table.columnAfter': 'Ajouter une colonne',
  'richtext.table.rowDelete': 'Supprimer la ligne',
  'richtext.table.columnDelete': 'Supprimer la colonne',
  'richtext.table.tableDelete': 'Supprimer le tableau',
  'richtext.table.merged': 'Ce tableau contient des cellules fusionnées. Modifiez ses lignes et colonnes dans le HTML.',
  'richtext.source.label': '{label}, HTML',
  'richtext.source.willRemove': 'L’enregistrement supprimera : {removed}',
  'richtext.source.removed': 'Supprimé, car impossible à enregistrer : {removed}',
  'richtext.paste.images': 'Images non collées : {count}. Ajoutez-les depuis Fichiers.',
  'richtext.paste.files': 'Ajoutez les images depuis Fichiers avec le bouton image.',
  'customers.title': 'Clients',
  'customers.plural': 'clients',
  'customers.singular': 'client',
  'customers.add': 'Ajouter un client',
  'customers.column.name': 'Nom du client',
  'customers.column.status': 'Statut du compte',
  // « Aucune coordonnée » s’accorde avec « coordonnée », féminin (**B77-002**).
  'customers.noContact': 'Aucune coordonnée',
  'customers.views.all': 'Tous',
  'articles.title': 'Articles de blog',
  'articles.plural': 'articles',
  'articles.add': 'Ajouter un article',
  'messages.title': 'Messages',
  'messages.plural': 'messages',
  'messages.column.from': 'De',
  'messages.status.new': 'Non lu',
  'discounts.title': 'Réductions',
  'discounts.subtitle': 'Codes saisis par le client au paiement',
  'discounts.list.title': 'Vos codes',
  'discounts.list.empty': 'Aucun code de réduction pour le moment.',
  'discounts.create.title': 'Créer un code',
  'discounts.create.action': 'Créer le code',
  'discounts.status.draft': 'Brouillon',
  'discounts.status.active': 'Actif',
  'discounts.activate': 'Activer',
  'discounts.field.code': 'Code',
  /**
   * L’écran des réductions, complété (**B70-004 / stream B**).
   *
   * Batch 70 a rendu le refus français à l’intérieur d’une page dont les
   * champs — « Percentage off », « Minimum basket » — restaient anglais. Une
   * page à moitié traduite est la même faute que la barre de navigation
   * anglaise autour d’un corps français : ces 23 clés la referment.
   */
  'discounts.create.note': 'Un nouveau code démarre en brouillon. Activez-le quand les dates et le montant sont bons — un brouillon n’est jamais accepté au paiement.',
  'discounts.status.archived': 'Archivé',
  'discounts.pause': 'Suspendre',
  'discounts.archive': 'Archiver',
  'discounts.until': 'jusqu’au {date}',
  'discounts.used': 'Utilisé {count} fois',
  'discounts.used.limited': 'Utilisé {count} fois sur {limit}',
  'discounts.describes.percentage': '{value} % de réduction',
  'discounts.describes.fixed': '{amount} {currency} de réduction',
  'discounts.field.code.help': 'Lettres, chiffres et traits d’union. Les clients le saisissent, alors gardez-le court.',
  'discounts.field.kind': 'Retire',
  'discounts.kind.percentage': 'Un pourcentage',
  'discounts.kind.fixed': 'Un montant fixe en {currency}',
  'discounts.field.percent': 'Pourcentage de réduction',
  'discounts.field.amount': 'Montant de la réduction en {currency}',
  'discounts.field.minimum': 'Panier minimum en {currency}',
  'discounts.field.limit': 'Nombre total d’utilisations autorisées',
  'discounts.field.endsAt': 'Se termine le',
  'discounts.field.optional': 'Facultatif.',
  'discounts.column.code': 'Code',
  'discounts.column.kind': 'Retire',
  'discounts.column.status': 'Statut',
  'discounts.column.used': 'Utilisé',
  /**
   * Le titre de la bannière que rend le refus ci-dessous.
   *
   * Traduit ici plutôt que laissé au comptage des clés absentes : cet écran
   * affiche désormais un refus en français à l’intérieur d’une bannière dont
   * le titre serait resté anglais, ce qui est pire qu’une bannière entièrement
   * anglaise — cela donne l’impression d’une traduction incomplète.
   */
  'discounts.failed': 'Cela n’a pas fonctionné',
  /**
   * Les refus côté marchand (**B66-005 / R32**), en regard de `en.ts`.
   *
   * `{max}`, `{min}`, `{code}` et `{ends}` sont des données — un nombre, le
   * code saisi par le marchand, une date — et jamais des mots écrits par la
   * plateforme (**B58-005**).
   */
  'discount.rule.codeRequired': 'Donnez à la réduction un code que les clients saisiront.',
  'discount.rule.codeTooLong': 'Ce code dépasse {max} caractères.',
  'discount.rule.codeCharacters':
    'Utilisez uniquement des lettres, des chiffres et des traits d’union — pas d’espaces.',
  'discount.rule.codeTaken': '{code} est déjà utilisé. Choisissez un autre code.',
  'discount.rule.kindRequired':
    'Choisissez si la réduction retire un pourcentage ou un montant fixe.',
  'discount.rule.valueWhole': 'Le montant doit être un nombre entier supérieur à zéro.',
  'discount.rule.percentageTooHigh': 'Un pourcentage ne peut pas dépasser {max}.',
  'discount.rule.currencyRequired': 'Un montant fixe doit indiquer sa devise.',
  'discount.rule.currencyInvalid':
    'Un montant fixe doit utiliser un code de devise à trois lettres, par exemple USD.',
  'discount.rule.endBeforeStart': 'La date de fin doit être postérieure à la date de début.',
  'discount.rule.minimumNegative': 'Un panier minimum ne peut pas être négatif.',
  'discount.rule.usageLimitWhole':
    'Une limite d’utilisation doit être un nombre entier, au moins {min}.',
  'discount.rule.dateUnreadable': 'Cette date n’est pas lisible par la plateforme.',
  'discount.rule.statusUnknown': 'Ce n’est pas un statut qu’une réduction peut avoir.',
  'discount.rule.notFound': 'Cette réduction n’existe pas dans cette boutique.',
  'discount.rule.alreadyEnded':
    'Ce code s’est terminé le {ends} — modifiez la date de fin avant de l’activer.',

  /**
   * Pourquoi une redirection est refusée (**B74-002**), en regard de `en.ts`.
   *
   * `{from}`, `{to}` et `{headers}` portent les mots du marchand — des chemins
   * qu’il a saisis, les colonnes de son propre fichier — et ne sont jamais
   * traduits (**B67-003** / **B58-005**). L’ordre des mots est celui du
   * français : « {from} redirige déjà vers {to} » ne s’obtient pas en
   * traduisant l’anglais mot à mot.
   */
  'redirect.rule.targetOffSite':
    'La cible doit être un chemin commençant par « / », ou une adresse complète commençant par https:// ou http://.',
  'redirect.rule.fromNotPath': 'Le chemin redirigé doit commencer par « / ».',
  'redirect.rule.selfLoop':
    'Ce chemin y mène déjà — une règle ne peut pas pointer vers elle-même.',
  'redirect.rule.homePage':
    'La page d’accueil ne peut pas être redirigée : tous les visiteurs quitteraient votre boutique.',
  'redirect.rule.sourceTaken': '{from} redirige déjà vers {to}. Supprimez d’abord cette règle.',
  'redirect.rule.notFound': 'Cette redirection n’existe plus.',
  'redirect.rule.unknown': 'Cette règle n’a pas pu être enregistrée.',
  'redirect.import.emptyFile': 'Aucun contenu de fichier à importer.',
  'redirect.import.noRows': 'Ce fichier ne contient aucune ligne.',
  'redirect.import.noPathColumn':
    'Aucune colonne de ce fichier n’indique un chemin à rediriger. Il contient : {headers}.',
  'redirect.import.tooManyRows':
    'Ce fichier contient {count} règles ; cet import en accepte {max} à la fois.',
  'redirect.failed': 'Cela n’a pas fonctionné.',

  'redirect.rule.circle':
    'Avec une règle existante, celle-ci ferait tourner les visiteurs en rond.',
  'redirect.rule.tooLong': 'Limitez chaque chemin à {max} caractères.',
  'redirect.rule.reserved': 'La plateforme utilise {from}, qui ne peut donc pas être redirigé.',
  'redirect.rule.changed':
    'Quelqu’un d’autre a modifié cette redirection pendant que vous l’aviez ouverte. Rechargez la page pour voir sa version.',
  'redirect.stale.pathMissing': 'Aucune page ne répond à cette adresse.',
  'redirect.export': 'Exporter',
  'redirect.import.open': 'Importer',
  'redirect.import.file': 'Choisir un fichier CSV',
  'redirect.import.done': 'Fermer',
  'redirect.cancel': 'Annuler',
  'redirect.edit.heading': 'Modifier la redirection',
  'redirect.edit.submit': 'Enregistrer la redirection',
  'redirect.row.edit': 'Modifier',
  'redirect.search.placeholder': 'Rechercher des redirections',
  'redirect.search.none': 'Aucune redirection ne correspond à cette recherche.',
  'redirect.delete.one': 'Supprimer cette redirection ?',
  'redirect.delete.many': 'Supprimer {count} redirections ?',
  'redirect.delete.body':
    'Toute personne suivant un ancien lien verra votre page « introuvable ». Cette action est irréversible.',

  // Boutique en ligne > Préférences.
  'nav.store.onlineStorePreferences': 'Préférences',
  'error.resource.preferences': 'les préférences de la boutique en ligne',
  'preferences.page.title': 'Préférences',
  'preferences.save': 'Enregistrer',
  'preferences.cancel': 'Annuler',
  'preferences.count': '{used} caractères utilisés sur {max}',
  'preferences.home.heading': 'Page d’accueil dans les résultats de recherche',
  'preferences.home.help':
    'Ce qu’un moteur de recherche peut afficher pour votre page d’accueil. Laissez le titre vide pour utiliser le nom de la boutique.',
  'preferences.home.title': 'Titre de la page d’accueil',
  'preferences.home.description': 'Méta-description',
  'preferences.image.heading': 'Image de partage social',
  'preferences.image.help':
    'Affichée lorsqu’on partage un lien vers votre boutique et que la page n’a pas sa propre image. Un format de 1200 × 628 pixels convient bien.',
  'preferences.image.choose': 'Choisir une image',
  'preferences.image.change': 'Changer l’image',
  'preferences.image.remove': 'Retirer',
  'preferences.image.none': 'Vos fichiers ne contiennent aucune image. Importez-en une d’abord.',
  'preferences.error.titleTooLong': 'Limitez le titre de la page d’accueil à {max} caractères.',
  'preferences.error.descriptionTooLong': 'Limitez la méta-description à {max} caractères.',
  'preferences.error.changed':
    'Quelqu’un d’autre a modifié ces préférences pendant que vous les aviez ouvertes. Rechargez la page pour voir sa version.',
  'preferences.error.imageMissing': 'Cette image ne se trouve plus dans vos fichiers.',
  'preferences.error.imageNotImage': 'Choisissez une image JPEG, PNG, GIF ou WebP.',

  // Boutique en ligne > Préférences : qui peut voir la boutique.
  'access.heading': 'Accès à la boutique',
  'access.state.open': 'Publique',
  'access.state.private': 'Privée',
  'access.now.open':
    'Tout le monde peut voir les pages et les articles que vous avez publiés, et les moteurs de recherche peuvent les référencer.',
  'access.now.password':
    'Seules les personnes qui ont le mot de passe peuvent voir votre boutique. Les autres trouvent une page de mot de passe à chaque adresse.',
  'access.now.noPassword':
    'Personne ne peut visiter votre boutique. Définissez un mot de passe pour la montrer aux personnes de votre choix.',
  'access.also.open': 'Les brouillons et les pages masquées restent invisibles.',
  'access.also.private':
    'Vos flux, votre plan de site et la recherche sont masqués aussi. Les liens d’aperçu que vous partagez fonctionnent jusqu’à leur expiration.',
  'access.files':
    'Une boutique privée est fermée aux visiteurs, mais toute personne qui a l’adresse d’un fichier peut ouvrir ce fichier. Ne téléversez rien qui doive rester secret.',
  'access.open': 'Ouvrir la boutique',
  'access.close': 'Rendre privée',
  'access.save': 'Enregistrer le mot de passe et le message',
  'access.password.set': 'Mot de passe',
  'access.password.change': 'Nouveau mot de passe',
  'access.password.help':
    '6 caractères au minimum. Vous le partagez avec vos visiteurs : n’utilisez pas celui de votre compte.',
  'access.password.changeHelp':
    'Un mot de passe est défini. Si vous le changez, les personnes qui utilisaient l’ancien devront saisir le nouveau.',
  'access.password.remove': 'Supprimer le mot de passe',
  'access.message.label': 'Message à vos visiteurs',
  'access.message.help':
    'Affiché sur la page de mot de passe. Laissez le champ vide pour ne rien afficher.',
  'access.confirm.open.title': 'Ouvrir votre boutique ?',
  'access.confirm.open.body':
    'Tout le monde pourra voir, dès maintenant, les pages et les articles que vous avez publiés.',
  'access.confirm.open.action': 'Ouvrir la boutique',
  'access.confirm.private.title': 'Rendre votre boutique privée ?',
  'access.confirm.private.body':
    'Dès maintenant, les visiteurs verront une page de mot de passe à chaque adresse. Des pages peuvent disparaître des résultats de recherche tant que la boutique est privée.',
  'access.confirm.private.noPassword':
    'Dès maintenant, les visiteurs verront une page de mot de passe à chaque adresse. Aucun mot de passe n’est défini : personne ne pourra entrer.',
  'access.confirm.private.action': 'Rendre privée',
  'access.confirm.removePassword.title': 'Supprimer le mot de passe ?',
  'access.confirm.removePassword.body':
    'Tant que votre boutique est privée, personne ne pourra entrer, y compris les personnes qui la visitent en ce moment.',
  'access.confirm.removePassword.action': 'Supprimer le mot de passe',
  'access.done.open': 'Votre boutique est ouverte.',
  'access.done.private': 'Votre boutique est privée.',
  'access.done.removePassword': 'Le mot de passe a été supprimé.',
  'access.banner.title': 'Votre boutique est privée',
  'access.banner.password': 'Les visiteurs ont besoin du mot de passe pour la voir.',
  'access.banner.noPassword': 'Personne ne peut encore la visiter.',
  'access.banner.manage': 'Ouvrir votre boutique',
  'access.error.state': 'Choisissez privée ou ouverte.',
  'access.error.passwordShort': 'Utilisez un mot de passe d’au moins {min} caractères.',
  'access.error.passwordLong': 'Limitez le mot de passe à {max} caractères.',
  'access.error.messageLong': 'Limitez le message à {max} caractères.',
  'access.error.changed':
    'Quelqu’un d’autre a modifié l’accès à la boutique pendant que vous aviez cette page ouverte. Rechargez-la pour voir sa version.',

  /** Pourquoi une règle ne mène plus nulle part (**B41-003**). */
  'redirect.stale.productMissing': 'Aucun produit publié avec cet identifiant.',
  'redirect.stale.collectionMissing': 'Aucune collection publiée avec cet identifiant.',
  'redirect.stale.pageMissing': 'Aucune page publiée avec cet identifiant.',
  'redirect.stale.blogMissing': 'Aucun blogue avec cet identifiant.',
  'redirect.stale.articleMissing': 'Aucun article publié avec cet identifiant dans ce blogue.',
  'redirect.stale.otherSite': 'La cible se trouve sur un autre site.',
  'redirect.stale.noProductHandle': 'La cible n’indique aucun identifiant de produit.',
  'redirect.stale.noCollectionHandle': 'La cible n’indique aucun identifiant de collection.',
  'redirect.stale.noPageHandle': 'La cible n’indique aucun identifiant de page.',
  'redirect.stale.noBlogHandle': 'La cible n’indique aucun identifiant de blogue.',
  'redirect.stale.noArticleHandle': 'La cible n’indique aucun identifiant d’article.',
  'redirect.stale.policyAlwaysPublished': 'Les pages de politiques sont toujours publiées.',
  'redirect.stale.pathNotChecked': 'Ce type de chemin n’est pas vérifié.',

  /**
   * L’écran des redirections lui-même (**B75-001**), en regard de `en.ts`.
   *
   * Les chemins d’exemple (`/pages/summer-sale`, `/collections/sale`) et les
   * noms de colonnes `from` / `to` ne sont pas traduits : ce sont des
   * échantillons de l’espace d’adresses du marchand et le contenu littéral que
   * son fichier doit porter (**B67-003**).
   *
   * Le deux-points français prend une espace insécable avant lui — d’où
   * « Ligne {line} — {from} : », qui n’est pas une faute de frappe.
   */
  'redirect.page.title': 'Redirections d’URL',
  'redirect.page.subtitle':
    'Les adresses qui n’existent plus, et où le visiteur est envoyé à la place',
  'redirect.form.heading': 'Ajouter une redirection',
  'redirect.form.help':
    'Commencez les deux par une barre oblique. Pour envoyer les visiteurs vers un autre site, saisissez son adresse complète, commençant par https://.',
  'redirect.form.from': 'Rediriger depuis',
  'redirect.form.to': 'Rediriger vers',
  'redirect.form.submit': 'Ajouter la redirection',
  'redirect.import.heading': 'Importer une table de redirections',
  'redirect.import.help':
    'Vous migrez depuis une autre boutique ? Collez un CSV d’anciens et de nouveaux chemins — une règle par ligne, avec une colonne {from} et une colonne {to}. Les règles fautives sont refusées et nommées ; les autres sont enregistrées.',
  'redirect.import.label': 'Table de redirections',
  'redirect.import.submit': 'Importer la table',
  'redirect.import.summary': '{created} nouvelles · {updated} mises à jour · {refused} incorrectes',
  'redirect.import.row': 'Ligne {line} — {from} :',
  'redirect.import.blankPath': '(vide)',
  'redirect.empty.heading': 'Aucune redirection pour l’instant',
  'redirect.empty.body':
    'Renommez une page et une redirection apparaît ici automatiquement, pour que l’ancienne adresse continue de fonctionner. Ajoutez les vôtres pour les liens que vous avez imprimés, partagés ou annoncés avant l’existence de la page.',
  'redirect.stale.bannerTitle': 'Certaines redirections ne mènent nulle part',
  'redirect.stale.bannerOne':
    'Une règle pointe vers quelque chose qui n’est plus publié. Toute personne suivant cet ancien lien est redirigée vers une page manquante.',
  'redirect.stale.bannerMany':
    '{count} règles pointent vers quelque chose qui n’est plus publié. Toute personne suivant ces anciens liens est redirigée vers une page manquante.',
  'redirect.automatic.one': '1 d’entre elles a été créée pour vous lors d’un renommage.',
  'redirect.automatic.many': '{count} d’entre elles ont été créées pour vous lors d’un renommage.',
  'redirect.table.from': 'Depuis',
  'redirect.table.to': 'Vers',
  'redirect.table.created': 'Créée le',
  'redirect.badge.targetMissing': 'Cible introuvable',
  'redirect.badge.external': 'Quitte votre boutique',
  'redirect.badge.automatic': 'Automatique',
  'redirect.badge.manual': 'Ajoutée par vous',
  'redirect.row.delete': 'Supprimer',
  'redirect.resource.singular': 'redirection',
  'redirect.resource.plural': 'redirections',

  /**
   * La page d’échec partagée par tous les écrans (**B76-001**), en regard de
   * `en.ts`.
   *
   * UNE phrase, et un nom à y mettre. `{resource}` est lui-même une clé — la
   * seule traduction imbriquée autorisée ici, et toujours un GROUPE NOMINAL,
   * jamais une phrase : il porte son propre article, parce que l’accord
   * appartient au nom et non à la phrase qui l’emprunte. « les redirections »,
   * « ce produit », « la bibliothèque de médias ».
   *
   * L’indice ne dit plus de lancer pnpm : une commande s’adresse à qui fait
   * tourner le serveur, pas à qui tient la boutique.
   */
  'error.load': 'Impossible de charger {resource}.',
  'error.notFound': 'Impossible de trouver {resource}.',
  'error.notFound.body':
    'Rien n’existe à cette adresse dans cette boutique. Cela appartient peut-être à une autre boutique de votre organisation.',
  'session.unreadable': 'Cette page n’a pas pu s’ouvrir',
  'session.kept.title': 'Le serveur est occupé',
  'session.kept.body': 'Cette page n’a pas pu être actualisée. Elle est restée telle quelle, avec tout ce que vous avez saisi. Réessayez dans un instant.',
  'error.resource.session': 'votre compte',
  'error.resource.partners': 'vos comptes partenaires',
  'error.tooLong': 'Ce texte dépasse {max} caractères. Raccourcissez-le et réessayez.',
  'error.textTooLong': 'Ce texte dépasse de {over} % la limite de {max} Ko. Les liens, les images et la mise en forme comptent aussi. Raccourcissez-le ou divisez-le en deux. Rien de ce que vous avez écrit n’est perdu.',
  'error.requestTooLarge': 'C’est plus que ce qui peut être envoyé en une fois. Raccourcissez le contenu et réessayez.',
  'error.tooLongToStore': 'L’un de ces textes est trop long pour être enregistré. Raccourcissez-le et réessayez.',
  'error.unreachable': 'Le serveur n’a pas répondu. Réessayez dans un instant.',
  'error.notKnown':
    'Le serveur n’a pas répondu : on ne sait pas si l’action a eu lieu. Rechargez la page pour le voir avant de recommencer.',
  'stores.none.title': 'Vous n’avez pas encore de boutique à ouvrir',
  'stores.none.body': 'Rédigez des articles, créez des pages et choisissez un design. Une nouvelle boutique est privée jusqu’à ce que vous l’ouvriez.',
  'stores.none.create': 'Créer une boutique',
  'stores.none.operator': 'Ouvrir l’espace opérateur',
  'error.unknown': 'Quelque chose a échoué sans dire quoi.',
  'error.hint.temporary': 'C’est généralement temporaire. Réessayez dans un instant.',
  'error.hint.noPublishedTheme': 'Cette boutique a-t-elle un thème publié ?',
  'error.hint.newInstallLink': 'Demandez à l’application de vous envoyer un nouveau lien d’installation.',
  'error.searchFailed': 'Impossible d’effectuer cette recherche.',
  'error.install.incomplete': 'Ce lien d’installation est incomplet.',
  'error.install.refused': 'Cette application ne peut pas être installée.',
  'error.install.incomplete.body': 'Il lui manque l’application, ou l’adresse de retour.',
  'error.install.notStarted': 'L’installation n’a pas pu être lancée.',

  'error.page.appLogs': 'Journaux',
  'error.page.apiHealth': 'État de l’API',
  'error.page.functions': 'Fonctions',
  'error.page.webhooks': 'Webhooks',
  'error.page.app': 'Application',
  'error.page.versions': 'Versions',
  'error.page.organization': 'Organisation',
  'error.page.search': 'Recherche',
  'error.page.blogs': 'Blogues',
  'error.page.messages': 'Messages de contact',
  'error.page.installApp': 'Installer l’application',
  'error.page.themeEditor': 'Éditeur de thème',
  'error.resource.app': 'cette application',
  'error.resource.apps': 'vos applications',
  'error.resource.appLog': 'le journal de cette application',
  'error.resource.appApiHealth': 'l’état de l’API de cette application',
  'error.resource.appFunctions': 'les fonctions de cette application',
  'error.resource.appWebhooks': 'les webhooks de cette application',
  'error.resource.appVersions': 'les versions de cette application',
  'error.resource.adRequest': 'cette demande',
  'error.resource.adRequests': 'vos demandes',
  'error.resource.blog': 'ce blogue',
  'error.resource.blogs': 'les blogues',
  'error.resource.catalog': 'ce catalogue',
  'error.resource.catalogs': 'les catalogues',
  'error.resource.collection': 'cette collection',
  'error.resource.collections': 'les collections',
  'error.resource.companies': 'les entreprises',
  'error.resource.company': 'cette entreprise',
  'error.resource.contentType': 'ce type de contenu',
  'error.resource.contentTypes': 'les types de contenu',
  'error.resource.customer': 'ce client',
  'error.resource.customers': 'les clients',
  'error.resource.discounts': 'les réductions',
  'error.resource.entry': 'cette entrée',
  'error.resource.giftCards': 'les cartes-cadeaux',
  'error.resource.inventory': 'l’inventaire',
  'error.resource.locations': 'les emplacements',
  'error.resource.mediaLibrary': 'la bibliothèque de médias',
  'error.resource.menu': 'ce menu',
  'error.resource.menus': 'les menus',
  'error.resource.messages': 'les messages',
  'error.resource.orders': 'les commandes',
  'error.resource.organisation': 'cette organisation',
  'error.resource.page': 'cette page',
  'error.resource.pages': 'les pages',
  'error.resource.partnerCatalogs': 'les catalogues partenaires',
  'error.resource.post': 'cet article',
  'error.resource.posts': 'les articles de blogue',
  'error.resource.product': 'ce produit',
  'error.resource.products': 'les produits',
  'error.resource.purchaseOrder': 'ce bon de commande',
  'error.resource.purchaseOrders': 'les bons de commande',
  'error.resource.redirects': 'les redirections',
  'error.resource.request': 'cette demande',
  'error.resource.requests': 'les demandes',
  'error.resource.segment': 'ce segment',
  'error.resource.segments': 'les segments',
  'error.resource.stores': 'les boutiques',
  'error.resource.transfer': 'ce transfert',
  'error.resource.transfers': 'les transferts',

  /**
   * Pourquoi une action est refusée (**B77-001**), en regard de `en.ts`.
   *
   * `{permission}` et `{module}` sont des IDENTIFIANTS — `giftCards.read`,
   * `gift-cards` — jamais traduits : ce sont les chaînes que la plateforme
   * utilise dans sa propre configuration, et précisément ce qu’un marchand doit
   * citer à la personne qui administre les rôles (**B58-005**).
   */
  'access.denied.permissionMissing':
    'Votre rôle n’inclut pas {permission}. Demandez à la personne qui gère les rôles de cette boutique de l’ajouter.',
  'access.denied.supportPermissionMissing':
    'Cette session d’assistance a été ouverte sans {permission} : elle ne peut pas faire cela.',
  'access.denied.supportSessionExpired':
    'Cette session d’assistance a expiré ou a été révoquée. Ouvrez-en une nouvelle pour continuer.',
  'access.denied.noStoreContext': 'Choisissez d’abord une boutique — cette action appartient à l’une d’elles.',
  'access.denied.storeMismatch':
    'Cela appartient à une autre boutique. Basculez vers celle-ci et réessayez.',
  'access.denied.moduleDisabledPlatform':
    '{module} est désactivé pour tout le monde en ce moment. Rien à changer de votre côté.',
  'access.denied.moduleDisabledStore': '{module} n’est pas activé pour cette boutique.',
  'access.denied.notEntitled': 'Le forfait de cette boutique n’inclut pas {module}.',
  'module.release.notSwitchable':
    '{module} ne peut pas être désactivé. La plateforme ne peut pas fonctionner sans ce module.',
  'module.release.reasonRequired': 'Indiquez pourquoi vous désactivez ce module.',
  'module.release.stateInvalid': 'Choisissez désactivé, boutiques sélectionnées ou public.',
  'module.release.unknownModule': 'Aucun module nommé {module} n’est installé.',
  'module.release.requiredBy':
    '{module} est requis par {dependents} dans des boutiques qui le perdraient. Désactivez d’abord ces modules, ou limitez-les aux mêmes boutiques.',
  'module.release.requires':
    '{module} a besoin de {dependencies}, dont certaines de ces boutiques ne disposent pas. Activez-le d’abord pour elles.',
  'module.release.storeRequiredBy':
    '{dependents} ne peut pas fonctionner sans {module}. Désactivez d’abord {dependents} pour cette boutique.',
  'module.release.storeRequires':
    '{module} a besoin de {dependencies}, que cette boutique a désactivé. Réactivez-le d’abord.',
  'module.release.unknownStores': 'Ces boutiques n’existent pas : {stores}.',
  'module.release.storeListInvalid':
    'Choisissez chaque boutique une seule fois, à ajouter ou à retirer, et pas plus de {limit} à la fois.',
  'module.release.offEverywhere':
    '{module} est désactivé pour toutes les boutiques et ne peut pas être activé ici.',
  'module.release.notReleasedHere': '{module} n’est pas encore disponible pour cette boutique.',
  'module.release.versionInvalid':
    'Cette modification n’a pas pu être vérifiée. Rechargez la page et réessayez.',
  'module.release.conflict':
    'Une autre personne a modifié {module}. Rechargez la page pour voir sa modification, puis réessayez.',

  /**
   * L’anglais qu’un composant garde dans son ÉTAT (**B74-001**), en regard de
   * `en.ts`.
   *
   * Quarante-sept de ces chaînes disaient une seule chose — *l’écriture n’a pas
   * abouti* — de quarante-sept façons. Une clé suffit. Les huit messages de
   * validation gardent la leur : « Saisissez le code à six chiffres » dit quoi
   * faire, pas seulement que ça a échoué.
   *
   * `{name}` porte le nom de fichier du marchand et n’est jamais traduit
   * (**B67-003**). Rien dans ces phrases ne s’accorde avec lui (**B77-002**) :
   * « Téléversement de {name}… » vaut pour n’importe quel nom.
   */
  'state.saved': 'Enregistré.',
  'state.saveFailed': 'Impossible d’enregistrer.',
  'state.actionFailed': 'Cela n’a pas fonctionné.',
  'state.staleWrite':
    'Quelqu’un d’autre a modifié ceci avant vous. Rechargez pour voir la version actuelle.',
  'state.publishedOnlineStore': 'Publié sur la boutique en ligne.',
  'state.upload.busy': 'Téléversement de {name}…',
  'state.upload.failed': 'Échec du téléversement de {name}.',
  'state.import.drafts.one': '1 produit importé comme brouillon.',
  'state.import.drafts.many': '{count} produits importés comme brouillons.',
  'state.email.invalid': 'Saisissez une adresse e-mail valide.',
  'state.password.required': 'Saisissez votre mot de passe.',
  'state.password.mismatch': 'Les deux mots de passe ne sont pas identiques.',
  'state.code.sixDigits': 'Saisissez le code à six chiffres.',
  'state.code.recovery': 'Saisissez un code de récupération.',
  'state.code.rejected': 'Ce code n’a pas été accepté.',
  'state.name.required': 'Saisissez le nom que les marchands verront.',
  'partner.error.createStore':
    'Seul un propriétaire ou un administrateur de ce partenaire peut créer une boutique.',
  'partner.error.notActive':
    'Ce compte partenaire n’est pas actif : il ne peut pas créer de boutique.',
  'state.agreement.required': 'Acceptez l’entente de partenariat pour continuer.',
  'state.notFoundInStore': 'introuvable dans cette boutique',
  'state.extension.loadFailed': 'Cette extension n’a pas pu être chargée.',
  'state.extension.recalculated': 'L’extension a demandé un recalcul.',

  /**
   * Les titres qu’un écran écrit dans son propre balisage (**B73-003**), en
   * regard de `en.ts`.
   *
   * Dix-neuf titres de bannière ne figurent pas ici : ils réutilisent les clés
   * que le lot 80 a déjà créées pour le corps de la même bannière
   * (`state.saveFailed`, `state.actionFailed`, `state.saved`). Deux
   * vocabulaires pour une seule phrase, c’est la duplication que ces lots
   * existent pour supprimer.
   *
   * Les six `placeholder=` restent en anglais : ce sont des exemples de
   * données du marchand (`Linen apron`, `AP-01`, `GBP`, `My Store`) et des
   * chemins (**B67-003**).
   */
  'auth.login': 'Connexion',
  'auth.resetPassword': 'Réinitialiser votre mot de passe',
  'auth.setNewPassword': 'Choisir un nouveau mot de passe',
  'auth.passwordChanged': 'Mot de passe modifié',
  'auth.checkInbox': 'Consultez votre boîte de réception',
  'auth.linkIncomplete': 'Ce lien est incomplet',
  'auth.linkFailed': 'Ce lien n’a pas fonctionné',
  'auth.invitationFailed': 'Cette invitation n’a pas fonctionné',
  'auth.emailConfirmed': 'Adresse e-mail confirmée',
  'auth.twoStep': 'Vérification en deux étapes',
  // « un des codes de récupération » s’accorde avec « code », « votre
  // application » avec « application » : chaque phrase porte son propre nom
  // (**B77-002**). Rien ici ne s’accorde avec la personne qui lit.
  'auth.twoStep.sub.recovery': 'Saisissez un des codes de récupération que vous avez conservés.',
  'auth.twoStep.sub.app': 'Saisissez le code à six chiffres de votre application d’authentification.',
  'auth.partnerStart': 'Comment souhaitez-vous démarrer comme partenaire ?',
  'auth.storeStart': 'Que voulez-vous faire en premier ?',

  // Les autres méthodes de connexion (**B82-036**, **B82-038**). Deux clés : le
  // verbe s’accorde avec le nombre de méthodes nommées.
  'signIn.or': 'ou',
  'signIn.pending.one':
    '{methods} arrive bientôt. Utilisez votre e-mail et votre mot de passe pour l’instant.',
  'signIn.pending.many':
    '{methods} arrivent bientôt. Utilisez votre e-mail et votre mot de passe pour l’instant.',
  'page.apiExplorer': 'Explorateur d’API',
  'page.modules': 'Modules',
  'page.developerMailbox': 'Boîte de réception du développeur',
  'page.chooseStore': 'Choisir une boutique',
  'page.createCatalog': 'Créer un catalogue',
  'page.partnerAccounts': 'Comptes partenaires',
  'page.scopeRequests': 'Demandes de portée',
  'page.security': 'Sécurité',
  'page.installedApps': 'Applications installées',
  'page.activeCharges': 'Frais actifs',
  'page.pastCharges': 'Passés',
  'page.chargesWaiting': 'En attente de votre part',
  'page.customData': 'Métachamps et métaobjets',
  'order.section.notesAndTags': 'Notes et étiquettes',
  'order.items.unreadable': 'Les articles de cette commande n’ont pas pu être lus à l’instant. La commande elle-même n’est pas touchée.',
  'order.items.none': 'Aucun article n’est enregistré sur cette commande.',
  'order.address.none': 'Aucune adresse ne figure sur cette commande. Elle est saisie au paiement.',
  'order.notes.notYet': 'Disponible seulement quand les commandes pourront être modifiées, en phase 3.',
  /**
   * Les titres que l’écran ASSEMBLAIT (**B81-003**).
   *
   * Aucune de ces phrases ne s’accorde avec le mot interpolé (**B77-002**) :
   * « Paramètres du partenaire {name} » plutôt que « Paramètres de {name} »,
   * qui aurait exigé une élision que le catalogue ne peut pas décider.
   */
  'invitation.join': 'Rejoindre {name}',
  // Aucune de ces deux phrases ne s’accorde avec la personne invitée.
  'invitation.sub.choosePassword': 'Choisissez un mot de passe, puis connectez-vous avec celui-ci.',
  'invitation.sub.accept': 'Acceptez l’invitation pour obtenir l’accès.',
  'page.app.apiHealth.titled': '{name} — Santé de l’API',
  // Même forme que `apiHealth.titled` ci-dessus (**B82-015**).
  'page.app.functions.titled': '{name} — Fonctions',
  'page.app.versions.titled': '{name} — Versions',
  // L’infinitif, comme « Choisir une boutique » et « Créer un catalogue ».
  'page.app.updateAccess': 'Mettre à jour les accès',
  'page.app.install': 'Installer l’application',
  'page.app.logs.sub': 'Chaque appel fait par {name} dans les {days} derniers jours',
  'page.app.webhooks.sub': 'Ce que {name} a demandé à recevoir, et ce qui a été reçu',
  'page.handleVersion.sub': '/{handle} · version {version}',
  'page.currencyVersion.sub': '{currency} · version {version}',
  'extension.notShowing': '{name} ne s’affiche pas',
  'metaobject.entriesUsing.one': '{count} entrée utilise ce type',
  'metaobject.entriesUsing.many': '{count} entrées utilisent ce type',

  // L’éditeur de type de contenu (**B82-038**). Le nom du type lui-même et le
  // type d’un champ viennent de `metaobjects.column.*`.
  'metaobject.displayName': 'Les entrées sont nommées par',
  'metaobject.displayName.help':
    'La valeur de ce champ identifie une entrée dans les listes.',
  'metaobject.locked.note':
    'Un champ existant ne peut être ni retiré ni retypé, et un nouveau champ ne peut pas être obligatoire dès le départ : des entrées deviendraient impossibles à enregistrer. Ajoutez-le facultatif, remplissez-le, puis rendez-le obligatoire.',
  'metaobject.fields': 'Champs',
  'metaobject.field.add': 'Ajouter un champ',
  'metaobject.field.name': 'Nom',
  'metaobject.field.key': 'Clé',
  'metaobject.field.key.fixed': 'Fixe une fois enregistré',
  'metaobject.field.required': 'Obligatoire',
  'metaobject.entries': 'Entrées',
  'metaobject.entries.none': 'Pas encore d’entrée de ce type.',
  'metaobject.reference.unknown': '« {field} » pointe vers un élément que cette boutique ne possède pas. Choisissez-en un autre.',
  'metaobject.entry.add': 'Ajouter une entrée',
  'metaobject.fieldType.single_line_text': 'Texte (une ligne)',
  'metaobject.fieldType.multi_line_text': 'Texte (plusieurs lignes)',
  'metaobject.fieldType.rich_text': 'Texte enrichi',
  'metaobject.fieldType.integer': 'Nombre entier',
  'metaobject.fieldType.decimal': 'Nombre décimal',
  'metaobject.fieldType.boolean': 'Vrai ou faux',
  'metaobject.fieldType.date': 'Date',
  'metaobject.fieldType.url': 'URL',
  'page.partnerSettings.sub': 'Paramètres du partenaire {name}',
  'variants.willBeRemoved.one': '{count} variante sera retirée',
  'variants.willBeRemoved.many': '{count} variantes seront retirées',
  'auth.continueTo': 'Continuer vers {brand}',
  'partner.focus.question': 'Quel est votre axe principal comme partenaire {brand} ?',
  'page.storeHome.welcome': 'Bienvenue chez {name}',
  'company.theirReference': 'Leur référence : {reference}',
  'page.newOfType': 'Nouvelle entrée : {name}',
  'page.search.results.sub': 'Résultats pour « {term} »',
  'page.partnerSearch.sub': 'Boutiques, applications et catalogues que cette organisation peut voir',
  'order.section.payment': 'Paiement',
  'order.section.customer': 'Client',
  'order.section.shippingAddress': 'Adresse de livraison',
  'banner.consent.personalData': 'Cette application demande des données personnelles',
  'banner.consent.blocked': 'Vous ne pouvez pas installer d’applications dans cette boutique',
  'banner.apps.stopped': 'Nous avons arrêté cette application',
  'banner.apps.merchantsInstall': 'Ce que les marchands installent',
  'banner.apps.sandbox': 'Ce que le bac à sable autorise',
  'banner.apps.notDeployed': 'Cette fonction n’a pas été déployée',
  // « bloquée » s’accorde avec « action », qui est féminin ; « le marchand
  // continue » ne s’accorde avec personne (**B77-002**).
  'banner.apps.failureBlocks': 'Si votre fonction échoue, cette action est bloquée',
  'banner.apps.failureAllows': 'Si votre fonction échoue, le marchand continue',
  'banner.apps.worthLooking': 'À regarder de près',
  'banner.platform.everyStore': 'Ceci s’applique à toutes les boutiques',
  'banner.explorer.realApi': 'Ceci est la véritable API',
  'banner.mailbox.unavailable': 'Indisponible',
  'banner.company.onHold': 'En attente',
  'banner.receiving.complete': 'Terminé',
  /**
   * Même phrase que `page.error.conflict` (« cette page ») et
   * `themes.editor.conflict` (« ce modèle »), avec son propre nom à chaque
   * fois : l’accord se décide sur le nom (**B77-002**).
   *
   * `banner.receiving.conflict` ne nomme rien, parce que cet écran sert à la
   * fois les bons de commande et les transferts : il dit ce qui a changé
   * plutôt que ce que c’était.
   */
  'banner.receiving.conflict': 'Quelqu’un d’autre a apporté des modifications',
  'banner.metaobject.conflict': 'Quelqu’un d’autre a modifié cette entrée',
  'banner.create.opening': 'Ouverture de l’éditeur…',
  'banner.email.confirm': 'Confirmez votre adresse e-mail',
  'banner.email.sent': 'Confirmation envoyée',
  'banner.email.sent.body': 'Consultez {email}. Le lien fonctionne pendant 24 heures.',
  'banner.email.resend': 'Renvoyer la confirmation',
  'banner.email.sending': 'Envoi…',
  'banner.email.failed': 'L’e-mail n’a pas pu être envoyé. Réessayez dans un instant.',

  /**
   * La ligne sous le titre, sur les mêmes écrans (**B73-003**).
   *
   * Rien ici ne s’accorde avec une valeur qu’on lui passe (**B77-002**), et
   * aucun exemple de données du marchand n’est traduit (**B67-003**).
   */
  'page.security.sub': 'Comment vous vous connectez à votre compte.',
  'page.apps.sub': 'Ce qu’est cette application, et ce qu’elle fait',
  'page.catalogs.sub':
    'Ensembles de produits que cette organisation propose aux marchands avec qui elle travaille',
  'page.partnerCatalogs.sub':
    'Ensembles de produits que les agences avec qui vous travaillez ont publiés dans cette boutique',
  'page.developerStores.sub':
    'Boutiques de développement, transferts, et boutiques sur lesquelles vous collaborez',
  'page.developerMailbox.sub':
    'Messages que le transport local a capturés au lieu de les envoyer. Les plus récents d’abord.',
  'page.partnerLeads.sub': 'Marchands que vous avez recommandés, et ce qu’il en est advenu',
  'page.partnerOverview.sub': 'Ce que cette organisation attend, et ce qu’elle peut atteindre',
  'page.storePicker.sub': 'Les boutiques que vous pouvez ouvrir',
  'auth.emailConfirmed.sub': 'Merci — nous savons comment vous joindre.',
  'auth.resetPassword.sub': 'Nous vous enverrons un lien par e-mail pour en choisir un nouveau.',
  'auth.setNewPassword.sub': 'Choisissez quelque chose que vous n’avez pas déjà utilisé ici.',
  'auth.linkIncomplete.sub':
    'Ouvrez de nouveau le lien reçu par e-mail, ou demandez-en un autre.',
  'auth.passwordChanged.sub': 'Connectez-vous avec votre nouveau mot de passe.',
  'auth.organization.region.sub':
    'Cela détermine votre région de versement et les règles fiscales applicables.',
  'auth.organization.name.sub':
    'Nous l’utilisons pour créer votre organisation. Vous pourrez le modifier plus tard dans les paramètres.',
  'auth.organization.goal.sub': 'Nous l’utilisons pour suggérer des ressources et des formations.',
  'auth.storeStart.sub': 'Votre réponse décide seulement de l’écran qui s’ouvre en premier. Le reste peut se faire à tout moment.',
  /**
   * Cinq clés que la règle de ce lot a trouvées : elles existaient en anglais
   * seulement, donc l’écran français affichait la clé anglaise sans que rien
   * n’échoue. Deux d’entre elles disent ce que `state.*` dit déjà — signalé
   * plutôt que fusionné ici (**B81-002**).
   */
  'organization.error.title': 'L’enregistrement a échoué',
  'page.sanitised.title': 'Une partie du balisage a été retirée',
  'products.archive.failed.title': 'Impossible d’archiver',
  'page.seo.error': 'L’enregistrement a échoué',





  /**
   * Le kit et les panneaux de l’Entity Toolkit (**B72-004**), en regard de
   * `en.ts`.
   *
   * `Pagination` est identique dans les deux langues : c’est la traduction, pas
   * une ligne oubliée. `{name}` porte le mot du marchand — une étiquette qu’il a
   * écrite — et n’est jamais traduit (**B67-003**).
   */
  'kit.dismiss': 'Fermer',
  'kit.pagination': 'Pagination',
  'kit.pagination.previous': 'Page précédente',
  'kit.pagination.next': 'Page suivante',
  'kit.views': 'Vues',
  'kit.selectRow': 'Sélectionner {name}',
  'kit.tag.remove': 'Retirer {name}',
  'kit.tag.item': 'cet élément',
  'panel.tags': 'Étiquettes',
  'panel.tags.add': 'Ajouter',
  'panel.metafields.fromCategory': 'De la catégorie',
  'panel.seo': 'Fiche dans les moteurs de recherche',
  'panel.seo.title': 'Titre de la page',
  'panel.seo.description': 'Méta-description',
  'panel.edit': 'Modifier',
  'panel.translations': 'Traductions',
  'panel.translations.outdated': 'À revoir',
  'panel.timeline': 'Chronologie',
  'panel.timeline.comment': 'Laisser un commentaire',
  'panel.timeline.commentPlaceholder': 'Laisser un commentaire…',
  'panel.timeline.post': 'Publier',

  /**
   * Les trous du kit que la liste d’attributs ne pouvait pas voir
   * (**B73-004**), en regard de `en.ts`.
   *
   * `Note` est le même mot dans les deux langues : c’est la traduction, pas une
   * ligne oubliée. `{plural}`, `{id}`, `{title}` et `{module}` sont des
   * VALEURS — un nom de ressource, l’identifiant d’une ligne, la section
   * demandée et le module qui la fournirait — interpolées telles quelles
   * (**B67-003**). La clé donne au français son propre ordre des mots.
   *
   * Et son propre ACCORD (**B77-002**). Cette clé disait « Sélectionner tous
   * les {plural} », ce qui impose le masculin au nom qu’on y insère : juste
   * pour « les produits », faux pour « les commandes ». La phrase ne doit rien
   * accorder avec la valeur — « l’ensemble des » vaut pour les deux genres,
   * et l’accord, s’il y en a un, porte sur un mot fixe de la phrase.
   */
  'kit.loading': 'Chargement…',
  'kit.selectAll': 'Sélectionner l’ensemble des {plural}',
  'kit.selectRow.item': 'Sélectionner l’élément {id}',
  'kit.row.position': 'ligne {position}',
  'kit.banner.info': 'Note',
  'kit.banner.success': 'Terminé',
  'kit.banner.warning': 'Avertissement',
  'kit.banner.critical': 'Erreur',
  'kit.saveBar.unsaved': 'Modifications non enregistrées',
  'kit.save': 'Enregistrer',
  'kit.discard': 'Annuler les modifications',
  'kit.discard.title': 'Annuler vos modifications ?',
  'kit.discard.body': 'Tout ce que vous avez modifié depuis le dernier enregistrement sera perdu.',
  'kit.discard.confirm': 'Annuler les modifications',
  'kit.discard.keep': 'Continuer la modification',
  'kit.back': 'Retour',
  'kit.password.show': 'Afficher le mot de passe',
  'kit.password.hide': 'Masquer le mot de passe',
  'kit.password.showShort': 'Afficher',
  'kit.password.hideShort': 'Masquer',
  'kit.columns': 'Colonnes',
  'panel.seo.untitled': 'Sans titre',
  'panel.seo.noDescription': 'Aucune description pour l’instant.',
  'kit.unavailable.heading': '{title} ne fait pas partie de cette installation',
  'kit.unavailable.body':
    'Cette section figure dans la navigation parce qu’elle appartient à la structure du produit, mais aucun module de cette installation ne la fournit encore. Rien n’est cassé et rien ne manque à votre boutique.',
  'kit.unavailable.providedBy': 'Elle apparaîtra ici dès que le module {module} sera activé.',

  /**
   * Les mots du cadre lui-même (**B71-005**), en regard de `en.ts`.
   *
   * Plusieurs sont des attributs `aria-label` ou `placeholder` : invisibles à
   * l’écran, lus à voix haute par un lecteur d’écran. Une boutique en français
   * dont le champ de recherche s’annonce « Search » est exactement le défaut
   * que ce lot referme.
   */
  'chrome.search': 'Rechercher',
  'chrome.viewAs': 'Voir en tant que',
  'chrome.assistant': 'Assistant',
  'chrome.notifications': 'Notifications',
  'chrome.unread': '{count} non lues',
  'chrome.navMain': 'Principale',
  'chrome.navPartner': 'Partenaire',
  'chrome.notInInstall': 'Absent de cette installation',
  'chrome.allStores': 'Toutes les boutiques',
  'chrome.organizations': 'Organisations',
  'chrome.appearance': 'Apparence',
  'chrome.appearance.system': 'Système',
  'chrome.appearance.light': 'Clair',
  'chrome.appearance.dark': 'Sombre',
  'chrome.signOut': 'Se déconnecter',
  'chrome.loading': 'Chargement',
  'chrome.close': 'Fermer',
  'chrome.searchSettings': 'Rechercher dans les paramètres',
  'chrome.noSettingsMatch': 'Aucun paramètre ne correspond à « {filter} ».',
  'chrome.storeCount': '{count} {plural}',
  'chrome.store': 'boutique',
  'chrome.stores': 'boutiques',

  /**
   * Les libellés de navigation (**B70-004**), en regard de `en.ts`.
   *
   * Certains sont identiques en français — Collections, Menus, Pages,
   * Segments, Notifications, Marchés — et c’est la bonne traduction, pas une
   * ligne oubliée : le test qui les couvre exige une entrée dans les deux
   * langues, jamais qu’elles diffèrent.
   */
  'nav.store.home': 'Accueil',
  'nav.store.orders': 'Commandes',
  'nav.store.requests': 'Demandes',
  'nav.store.drafts': 'Brouillons',
  'nav.store.products': 'Produits',
  'nav.store.collections': 'Collections',
  'nav.store.inventory': 'Inventaire',
  'nav.store.purchaseOrders': 'Bons de commande',
  'nav.store.transfers': 'Transferts',
  'nav.store.partnerCatalogs': 'Catalogues partenaires',
  'nav.store.giftCards': 'Cartes-cadeaux',
  'nav.store.customers': 'Clients',
  'nav.store.segments': 'Segments',
  'nav.store.companies': 'Entreprises',
  'nav.store.growth': 'Croissance',
  'nav.store.discounts': 'Réductions',
  'nav.store.content': 'Contenu',
  'nav.store.pages': 'Pages',
  'nav.store.metaobjects': 'Métaobjets',
  'nav.store.files': 'Fichiers',
  'nav.store.menus': 'Menus',
  'nav.store.blogPosts': 'Articles de blog',
  'nav.store.markets': 'Marchés',
  'nav.store.finance': 'Finances',
  'nav.store.analytics': 'Analyses',
  'nav.store.onlineStore': 'Boutique en ligne',
  'nav.store.agentic': 'Agentique',
  'nav.store.add': 'Ajouter',
  'nav.store.settings': 'Paramètres',
  'nav.store.urlRedirects': 'Redirections d’URL',
  'nav.section.salesChannels': 'Canaux de vente',
  'nav.section.apps': 'Applications',
  'nav.section.admin': 'Administration',
  'nav.partner.overview': 'Accueil',
  'nav.partner.stores': 'Boutiques',
  'nav.partner.apps': 'Distribution d’applications',
  'nav.partner.appAds': 'Publicités d’applications',
  'nav.partner.sales': 'Ventes',
  'nav.partner.themes': 'Thèmes',
  'nav.partner.payouts': 'Versements',
  'nav.partner.team': 'Équipe',
  'nav.partner.settings': 'Paramètres',
  'nav.developer.stores': 'Boutiques',
  'nav.developer.apps': 'Applications',
  'nav.developer.catalogs': 'Catalogues',
  'nav.developer.partnerOrganization': 'Organisation partenaire',
  'nav.settings.general': 'Général',
  'nav.settings.plan': 'Forfait',
  'nav.settings.billing': 'Facturation',
  'nav.settings.payments': 'Paiements',
  'nav.settings.checkout': 'Passage à la caisse',
  'nav.settings.customerAccounts': 'Comptes clients',
  'nav.settings.shipping': 'Expédition et livraison',
  'nav.settings.taxes': 'Taxes et droits de douane',
  'nav.settings.locations': 'Emplacements',
  'nav.settings.markets': 'Marchés',
  'nav.settings.apps': 'Applications',
  'nav.settings.salesChannels': 'Canaux de vente',
  'nav.settings.domains': 'Domaines',
  'nav.settings.customerEvents': 'Événements clients',
  'nav.settings.notifications': 'Notifications',
  'nav.settings.customData': 'Métachamps et métaobjets',
  'nav.settings.languages': 'Langues',
  'nav.settings.privacy': 'Confidentialité des clients',
  'nav.settings.policies': 'Politiques',
  'nav.settings.organizationDetails': 'Organisation',
  'nav.settings.organizationAccount': 'Utilisateurs',
  'pages.title': 'Pages',
  'pages.plural': 'pages',
  'pages.singular': 'page',
  'pages.add': 'Ajouter une page',
  // Les entrées du menu Ajouter. Chaque verbe s'accorde avec le genre de son
  // propre nom — « une page », « un menu » — plutôt qu'avec une formule unique
  // appliquée à tous les noms (B77-002).
  'collections.add': 'Ajouter une collection',
  'requests.add': 'Créer une demande',
  'menus.add': 'Ajouter un menu',
  'transfers.add': 'Créer un transfert',
  'segments.add': 'Créer un segment',
  'companies.add': 'Ajouter une entreprise',
  'purchaseOrders.add': 'Créer un bon de commande',
  'metaobjects.add': 'Ajouter une définition de métaobjet',
  'pages.column.title': 'Titre',
  'pages.column.status': 'Visibilité',
  'pages.views.published': 'Publiées',
  'pages.views.draft': 'Brouillons',
  'page.field.title': 'Titre',
  'page.field.content': 'Contenu',
  'page.save': 'Enregistrer',
  'page.duplicate': 'Dupliquer',
  'page.visibility.title': 'Visibilité',
  'page.visibility.visible': 'Visible',
  'page.visibility.hidden': 'Masquée',
  'page.visibility.publish': 'Publier',
  'page.visibility.unpublish': 'Dépublier',
  'page.schedule.label': 'Programmer la publication',
  'page.schedule.action': 'Programmer',
  'page.schedule.cancel': 'Annuler la programmation',
  'page.versions.title': 'Versions',
  'page.versions.restore': 'Restaurer',
  'page.versions.preview': 'Aperçu',
  'page.history.title': 'Historique',
  'organization.title': 'Organisation',
  'organization.subtitle': 'L’entreprise sous laquelle ces boutiques opèrent',
  'organization.name': 'Nom de l’organisation',
  'organization.entities.title': 'Entités juridiques',
  'organization.entities.add': 'Ajouter une entreprise',
  'organization.entities.name': 'Nom de l’entreprise',
  'organization.entities.country': 'Immatriculée en',
  'organization.stores.title': 'Boutiques',
  'organization.users.title': 'Utilisateurs',
  'organization.invitations.title': 'Invitations',
  'organization.invitations.send': 'Envoyer l’invitation',
  'organization.invitations.email': 'Adresse e-mail',
  'organization.missing.title': 'Ce qui n’existe pas encore',
  'organization.save': 'Enregistrer',
  'organization.counts.stores.many': '{count} boutiques',
  'organization.counts.people.one': '1 personne',
  'organization.counts.people.many': '{count} personnes',

  // Orders — enough of the screen to prove the chain on a real surface.
  'orders.title': 'Commandes',
  'orders.singular': 'commande',
  'orders.plural': 'commandes',
  'orders.column.reference': 'Commande',
  'orders.column.date': 'Date',
  'orders.column.customer': 'Client',
  'orders.column.total': 'Total',
  'orders.column.payment': 'Paiement',
  'orders.column.fulfilment': 'Traitement',
  'orders.payment.paid': 'Payée',
  'orders.payment.pending': 'Paiement en attente',
  'orders.payment.unpaid': 'Impayée',
  'orders.payment.failed': 'Paiement refusé',
  'orders.fulfilment.fulfilled': 'Traitée',
  'orders.fulfilment.partial': 'Partiellement traitée',
  'orders.fulfilment.unfulfilled': 'Non traitée',
  'orders.fulfilment.cancelled': 'Annulée',
  /**
   * Les listes — et l’accord qui ne doit jamais dépendre de la valeur
   * (**B77-002**).
   *
   * Ces phrases interpolent le nom de la ressource : « produits » (masculin),
   * « commandes » (féminin), « redirections » (féminin). Elles supposaient un
   * genre — « Aucune {plural} », « tous les {plural} », « {plural}
   * sélectionnés » — donc chacune était fausse pour la moitié des écrans, et
   * « Aucune commandes » s’affichait déjà.
   *
   * La règle : rien dans la phrase ne s’accorde avec la valeur. « de » et
   * « des » valent pour les deux genres ; « correspondant » est invariable ;
   * « Tout est sélectionné » n’accorde rien ; et là où un participe est
   * nécessaire, il porte sur un mot fixe (« élément »), pas sur le nom inséré.
   */
  'list.empty': 'La liste des {plural} est vide.',
  'list.empty.filtered': 'Rien dans la liste des {plural} ne correspond à ces filtres.',
  'list.search': 'Rechercher des {plural}',
  'list.filters.add': 'Ajouter un filtre…',
  'list.empty.search.title': 'Aucun résultat parmi les {plural}',
  'list.empty.search.description': 'Modifiez les filtres ou le terme recherché',
  'list.filters.clearAll': 'Tout effacer',
  'list.selected.all': 'Tout est sélectionné ({count} {plural})',
  // Un et plusieurs sont deux clés : « 1 sélectionnés » n’est pas du français.
  'list.selected.one': '{count} élément sélectionné',
  'list.selected.some': '{count} éléments sélectionnés',
  'orders.views.all': 'Toutes',
  'orders.views.unfulfilled': 'Non traitées',
  'orders.views.unpaid': 'Impayées',
  'orders.views.pending': 'Paiement en attente',
  'orders.filters.fulfilment': 'Statut du traitement',
  'orders.filters.payment.pending': 'En attente',
  'orders.filters.payment.unpaid': 'Impayée',
  'orders.filters.payment.failed': 'Refusée',
  'orders.filters.fulfilment.unfulfilled': 'Non traitée',
  'orders.filters.fulfilment.partial': 'Partiellement traitée',
  'orders.filters.fulfilment.fulfilled': 'Traitée',
  'orders.filters.fulfilment.cancelled': 'Annulée',

  // Products — enough to prove the chain on a second full screen.
  'products.title': 'Produits',
  'products.singular': 'produit',
  'products.plural': 'produits',
  'products.import': 'Importer',
  'products.import.title': 'Importer des produits',
  'products.import.subtitle': 'Reprendre un catalogue depuis un fichier, ligne par ligne',
  'products.import.file': 'Le fichier',
  'products.import.help':
    'Un fichier CSV exporté de votre ancienne boutique. Chaque ligne est jugée séparément : une ligne incorrecte est refusée et nommée, les autres sont importées.',
  'products.import.choose': 'Choisir un fichier',
  'products.import.contents': 'Contenu du fichier',
  'products.import.columns':
    'Colonnes lues : titre, description, prix, fournisseur, type de produit, statut, étiquettes, collections, une ancienne adresse à conserver, Image Src, et les colonnes Option/Déclinaison — les lignes partageant un identifiant forment un seul produit avec ses déclinaisons. Les autres colonnes sont signalées après l’import plutôt qu’ignorées en silence.',
  'products.import.metafields.undefined': 'Champs personnalisés sans définition dans cette boutique',
  'products.import.run': 'Importer',
  'products.import.failed': 'Ce fichier n’a pas pu être importé',
  'products.import.done.all': 'Tout a été importé',
  'products.import.done.partial': 'Importé, avec des lignes à corriger',
  'products.import.drafts': 'Les produits importés sont des brouillons, sauf mention contraire dans le fichier — rien ne part en ligne sans être vu.',
  'products.import.image.failed': 'L’image n’a pas pu être récupérée',
  'products.import.ignored': 'Colonnes que cet import ne lit pas',
  'products.import.collections.missing': 'Collections que cette boutique ne possède pas',
  'products.import.created': 'Créé',
  'products.import.refused': 'Refusé',
  'products.import.variant': 'Déclinaison',
  'products.import.variants.unpriced': 'Combinaisons dont le fichier ne donne pas le prix',
  'products.import.view': 'Voir les produits',
  'import.tooLarge': 'Ce fichier dépasse 1 Mo, le maximum pour un import. Divisez-le en fichiers plus petits et importez-les l’un après l’autre.',
  'products.add': 'Ajouter un produit',
  'products.column.product': 'Produit',
  'products.column.status': 'Statut',
  'products.column.price': 'Prix',
  'products.filters.status': 'Statut',
  'products.filters.type': 'Type de produit',
  'products.filters.vendor': 'Fournisseur',
  'products.status.active': 'Actif',
  'products.status.draft': 'Brouillon',
  'products.status.archived': 'Archivé',
  'products.views.all': 'Tous',
  'products.views.active': 'Actifs',
  'products.views.draft': 'Brouillons',
  'products.views.archived': 'Archivés',
  'products.archive.action': 'Archiver',
  'products.archive.cancel': 'Annuler',
  'products.archive.title.one': 'Archiver ce produit ?',
  'products.archive.title.many': 'Archiver {count} produits ?',

  // App ads
  'ads.title': 'Publicités d’applications',
  'ads.subtitle': 'Demandez à la plateforme de promouvoir une de vos applications',
  'ads.failed': 'Cela n’a pas fonctionné',
  'ads.how.title': 'Comment cela fonctionne aujourd’hui',
  'ads.how.body':
    'Les emplacements ne sont ni vendus ni facturés pour l’instant, et rien n’est diffusé — il n’y a ni impressions ni dépenses à vous montrer, et cette page n’en inventera pas. Une demande indique à la plateforme ce que vous souhaitez ; quelqu’un y répond ici.',
  'ads.list.title': 'Vos demandes',
  'ads.list.empty': 'Vous n’avez pas encore demandé d’emplacement.',
  'ads.status.draft': 'Brouillon',
  'ads.status.submitted': 'Envoyée',
  'ads.status.accepted': 'Acceptée',
  'ads.status.declined': 'Refusée',
  'ads.status.withdrawn': 'Retirée',
  'ads.placement.app-directory': 'Répertoire des applications',
  'ads.placement.app-detail-related': 'Applications similaires, sur la page d’une application',
  'ads.placement.partner-newsletter': 'Infolettre des partenaires',
  'ads.from': 'du {date}',
  'ads.to': 'au {date}',
  'ads.awaiting.you': 'En attente de votre part.',
  'ads.awaiting.platform': 'En attente de la plateforme.',
  'ads.said': 'La plateforme a répondu : {reason}',
  'ads.send': 'Envoyer à la plateforme',
  'ads.withdraw': 'Retirer',
  'ads.create.title': 'Demander un emplacement',
  'ads.create.action': 'Enregistrer comme brouillon',
  'ads.create.noApps': 'Vous n’avez pas encore d’application à promouvoir. Publiez-en une d’abord.',
  'ads.field.name': 'À quoi cela sert-il ?',
  'ads.field.name.help': 'Un nom que vous reconnaîtrez dans cette liste.',
  'ads.field.app': 'Application',
  'ads.field.placement': 'Emplacement',
  'ads.field.from': 'Du',
  'ads.field.to': 'Au',
  'ads.field.note': 'Ce que la plateforme devrait savoir',

  'ads.detail.subtitle': 'Une demande d’emplacement',
  'ads.detail.back': 'Toutes les demandes',
  'ads.detail.state': 'Où en est cette demande',
  'ads.detail.state.draft': 'Enregistrée, et personne n’a encore été sollicité.',
  'ads.detail.state.submitted': 'Chez la plateforme. Rien n’arrive à votre application pendant sa lecture.',
  'ads.detail.state.accepted': 'La plateforme a accepté cette demande.',
  'ads.detail.state.declined': 'La plateforme a refusé cette demande.',
  'ads.detail.state.withdrawn': 'Vous l’avez retirée avant toute réponse.',
  'ads.detail.awaiting.you': 'C’est à vous — envoyez-la quand vous êtes prêt.',
  'ads.detail.awaiting.platform': 'C’est au tour de la plateforme.',
  'ads.detail.decidedOn': 'Répondu le {date}.',
  'ads.detail.reason': 'La plateforme a répondu : {reason}',
  'ads.detail.accepted.title': 'Acceptée ne veut pas dire diffusée',
  'ads.detail.accepted.body':
    'Quelqu’un à la plateforme a accepté cette demande. C’est tout ce qui s’est passé : aucun emplacement n’est diffusé, rien n’est montré à un marchand, et vous n’êtes pas facturé. Il n’y a ni impressions, ni clics, ni dépenses derrière cet écran, car il n’y a rien à mesurer.',
  'ads.detail.accepted.next':
    'Lorsque les emplacements commenceront à être diffusés, les chiffres apparaîtront ici — de vrais chiffres, issus d’une vraie diffusion.',
  'ads.detail.request': 'Ce que vous avez demandé',
  'ads.detail.app': 'Application',
  'ads.detail.placement': 'Emplacement',
  'ads.detail.window': 'Dates',
  'ads.detail.window.value': 'du {from} au {to}',
  'ads.detail.window.open': 'sans limite',
  'ads.detail.window.any': 'Aucune date — quand cela convient à la plateforme',
  'ads.detail.note': 'Votre note',

  // Inventaire
  'inventory.title': 'Inventaire',
  'inventory.noLocations': 'Aucun emplacement pour l’instant — ajoutez-en un dans les paramètres avant de compter le stock.',
  'inventory.location': 'Emplacement',
  'inventory.location.all': 'Tous les emplacements',
  'inventory.count.one': '{count} article',
  'inventory.count.many': '{count} articles',
  'inventory.column.product': 'Produit',
  'inventory.column.sku': 'UGS',
  'inventory.column.incoming': 'Attendu',
  'inventory.column.committed': 'Réservé',
  'inventory.column.available': 'Disponible',
  'inventory.column.onHand': 'En stock',
  'inventory.empty':
    'Aucun stock enregistré ici. La réception d’un bon de commande ou d’un transfert crée le premier comptage.',
  'inventory.owes': '0 · doit {count}',
  'inventory.removeOne': 'Retirer une unité',
  'inventory.addOne': 'Ajouter une unité',
  'inventory.error.wholeUnits': 'Unités entières uniquement',
  'inventory.error.save': 'Enregistrement impossible',
  'inventory.error.adjust': 'Ajustement impossible',

  // Fichiers
  'files.title': 'Fichiers',
  'files.subtitle': 'Images et documents que vous avez téléversés, et les adresses où ils répondent',
  'files.tab.all': 'Tous',
  'files.tab.archived': 'Archivés',
  'files.search': 'Rechercher des fichiers',
  'files.upload': 'Téléverser des fichiers',
  'files.failed': 'Cela n’a pas fonctionné.',
  'files.filter.sort': 'Trier par',
  'files.kind.image': 'Images',
  'files.kind.document': 'Documents',
  'files.sort.newest': 'Plus récents d’abord',
  'files.sort.oldest': 'Plus anciens d’abord',
  'files.sort.name': 'Nom A–Z',
  'files.sort.largest': 'Plus volumineux d’abord',
  'files.count.one': '{count} fichier',
  'files.count.many': '{count} fichiers',
  'files.empty.title': 'Aucun fichier',
  'files.empty.body':
    'Téléversez une image ou un document et il reçoit une adresse à coller dans une page, un produit ou un thème.',
  'files.empty.search.title': 'Aucun fichier ne correspond à cette recherche',
  'files.empty.archived.title': 'Rien d’archivé',
  'files.empty.archived.body':
    'Les fichiers archivés sont conservés et continuent de fonctionner — tout ce qui pointe déjà vers l’un d’eux se charge encore. Rien n’a été archivé ici.',
  'files.empty.readOnly': 'Votre accès permet de consulter la bibliothèque mais pas d’y ajouter.',
  'files.close': 'Fermer',
  'files.alt': 'Texte alternatif',
  'files.alt.help':
    'Ce que montre le fichier. Lu à voix haute par les lecteurs d’écran et utilisé lorsqu’une image ne peut pas se charger.',
  'files.restore': 'Restaurer',
  'files.archive': 'Archiver',
  'files.delete': 'Supprimer',
  'files.archive.note':
    'L’archivage conserve le fichier et son adresse en état de marche. La suppression retire le fichier lui-même, et tout ce qui pointe déjà vers lui cessera de se charger.',
  'files.sort.name-desc': 'Nom Z–A',
  'files.sort.smallest': 'Moins volumineux d’abord',
  'files.filter.kind': 'Type',
  'files.filter.size': 'Taille du fichier',
  'files.filter.usedIn': 'Utilisé dans',
  'files.filter.alt': 'Texte alternatif',
  'files.kind.video': 'Vidéos',
  'files.size.small': 'Moins de 1 Mo',
  'files.size.medium': 'De 1 à 5 Mo',
  'files.size.large': 'Plus de 5 Mo',
  'files.usedIn.any': 'Quelque part',
  'files.usedIn.none': 'Nulle part',
  'files.usedIn.post': 'Articles de blog',
  'files.usedIn.page': 'Pages',
  'files.usedIn.product': 'Produits',
  'files.usedIn.collection': 'Collections',
  'files.usedIn.theme': 'Thèmes',
  'files.alt.present': 'Avec texte alternatif',
  'files.alt.missing': 'Sans texte alternatif',
  'files.layout.list': 'Liste',
  'files.layout.grid': 'Grille',
  'files.one': 'fichier',
  'files.many': 'fichiers',
  'files.name': 'Nom du fichier',
  'files.name.help': 'Seul le nom affiché ici change. Les liens vers ce fichier continuent de fonctionner.',
  'files.column.date': 'Date d’ajout',
  'files.column.size': 'Taille',
  'files.column.link': 'Lien',
  'files.selected': 'Sélection : {count}',
  'files.pageOf': 'Page {page} sur {pages}',
  'files.empty.filtered.body': 'Effacez la recherche ou les filtres pour voir tous les fichiers.',
  'files.storage.used.one': '{used} stocké',
  'files.storage.used.many': '{used} stockés',
  'files.storage.of.one': '{used} stocké sur {quota}',
  'files.storage.of.many': '{used} stockés sur {quota}',
  'files.drop': 'Déposez les fichiers à téléverser',
  'files.upload.limit': 'Jusqu’à {size} par fichier, ou {video} pour une vidéo',
  'files.upload.summary': 'Téléversement : {done} sur {total}',
  'files.upload.summaryFailed': 'Téléversement : {done} sur {total}, {failed} en échec',
  'files.upload.dismiss': 'Fermer la liste',
  'files.upload.retry': 'Réessayer',
  'files.upload.retryNamed': 'Réessayer {name}',
  'files.upload.progress': 'Téléversement de {name}',
  'files.upload.state.waiting': 'En attente',
  'files.upload.state.sending': 'Téléversement…',
  'files.upload.state.checking': 'Vérification…',
  'files.upload.state.held': 'En attente du serveur. La suite est automatique.',
  'files.upload.state.done': 'Téléversé',
  'files.upload.network': 'Le serveur est injoignable. Vérifiez votre connexion, puis réessayez.',
  'files.upload.notKnown':
    'La connexion a été perdue à la toute fin : on ne sait pas si ce fichier a été enregistré. Rechargez la page et cherchez-le avant de le renvoyer.',
  'files.upload.cancelled': 'Le téléversement a été annulé.',
  'files.upload.tooMany': 'Seuls {count} fichiers peuvent être téléversés à la fois.',
  'files.upload.signedOut': 'Votre session est terminée. Reconnectez-vous.',
  'files.upload.otherStore':
    'Une autre boutique est ouverte dans ce navigateur. Rechargez cette page pour revenir à celle-ci.',
  'files.details': 'Détails du fichier',
  'files.loading': 'Chargement des fichiers',
  'files.openNamed': 'Ouvrir {name}',
  'files.open': 'Ouvrir le fichier',
  'files.save': 'Enregistrer',
  'files.saved': 'Modifications enregistrées.',
  'files.cancel': 'Annuler',
  'files.discard': 'Abandonner les modifications',
  'files.discard.body': 'Vous avez des modifications non enregistrées.',
  'files.copy': 'Copier le lien',
  'files.copy.named': 'Copier le lien vers {name}',
  'files.copy.copied': 'Copié',
  'files.copy.refused': 'Copie impossible',
  'files.replace': 'Remplacer le fichier',
  'files.replacing': 'Remplacement…',
  'files.replaced': 'Fichier remplacé. Son adresse n’a pas changé.',
  'files.replace.help':
    'Le nouveau fichier doit être au même format. Il apparaît partout où celui-ci est utilisé.',
  'files.focal.help': 'Cliquez sur la partie à garder visible lorsque l’image est recadrée.',
  'files.focal.at':
    'Point focal à {x} % de la largeur et {y} % de la hauteur. Déplacez-le avec les touches fléchées.',
  'files.focal.unset': 'Aucun point focal. Définissez-en un avec les touches fléchées.',
  'files.focal.remove': 'Supprimer le point focal',
  'files.used.title': 'Utilisé dans',
  'files.used.nowhere': 'Aucune utilisation trouvée dans vos contenus.',
  'files.used.checking': 'Recherche des utilisations de ces fichiers',
  'files.used.untitled': 'Sans titre',
  'files.used.post': 'Article de blog',
  'files.used.page': 'Page',
  'files.used.policy': 'Politique',
  'files.used.product': 'Produit',
  'files.used.collection': 'Collection',
  'files.used.theme': 'Thème',
  'files.used.blog': 'Blog',
  'files.used.metaobject': 'Entrée de métaobjet',
  'files.used.preferences': 'Préférences de la boutique en ligne',
  'files.used.other': 'Autre contenu',
  'files.deleteFiles': 'Supprimer les fichiers',
  'files.delete.titleOne': 'Supprimer ce fichier ?',
  'files.delete.title': 'Supprimer {count} fichiers ?',
  'files.delete.body': 'Cette action est irréversible.',
  'files.delete.usedTitle': 'Ces fichiers sont utilisés',
  'files.delete.usedBody': 'Les emplacements ci-dessous ne les afficheront plus.',
  'files.delete.someFailed':
    'Suppression impossible pour {count}. Fermez cette fenêtre et réessayez.',
  'files.status.someFailed': 'Modification impossible pour {count}.',
  'files.picker.title': 'Sélectionner un fichier',
  'files.picker.titleMany': 'Sélectionner des fichiers',
  'files.picker.add': 'Sélectionner',
  'files.picker.addMany': 'Sélectionner {count} fichiers',
  'files.picker.clear': 'Effacer la sélection',
  'files.picker.empty': 'Aucun fichier à choisir. Téléversez-en un pour l’utiliser ici.',
  'files.error.name': 'Un fichier doit avoir un nom.',
  'files.error.empty': 'Ce fichier est vide.',
  'files.error.tooLarge': 'Ce fichier dépasse la limite de {megabytes} Mo.',
  'files.error.type': 'Ce type de fichier ne peut pas être stocké ici.',
  'files.error.heic':
    'La plupart des navigateurs n’affichent pas les images HEIC. Enregistrez-la en JPEG, puis téléversez-la.',
  'files.error.pixels': 'Cette image dépasse la limite de {megapixels} mégapixels.',
  'files.error.ratio':
    'Cette image est trop étroite. Un côté peut mesurer au plus 100 fois l’autre.',
  'files.error.svg': 'Ce SVG n’a pas pu être lu.',
  'files.error.quota': 'Il n’y a plus de place pour ce fichier. Supprimez d’abord des fichiers.',
  'files.error.serverFull': 'Le serveur n’a pas de place pour ce fichier pour le moment. Réessayez plus tard.',
  'files.error.sameType': 'Le nouveau fichier doit être au même format que celui qu’il remplace.',
  'files.error.focalPoint': 'Ce point focal n’est pas sur l’image.',
  'files.error.bulk': 'Choisissez entre 1 et {count} fichiers.',
  'files.error.missing': 'Ce fichier n’existe plus.',
  'files.error.conflict': 'Quelqu’un d’autre a modifié ce fichier. Rechargez-le, puis réessayez.',

  // Cartes-cadeaux
  'common.back': 'Retour',
  'collection.seo.fieldTitle': 'Titre de la collection',
  'collection.field.title': 'Titre',
  'collection.field.description': 'Description',
  'collection.field.handle': 'Identifiant d’URL',
  'collection.untitled': 'Collection sans titre',

  // --- theme library and editor (lane themes)
  'themes.library.subtitle': 'Votre thème en ligne et les brouillons sur lesquels vous travaillez.',
  'themes.library.drafts': 'Thèmes en brouillon',
  'themes.library.draft': 'Brouillon',
  'themes.library.noDrafts': 'Aucun thème en brouillon. Dupliquez votre thème en ligne pour essayer des modifications sans les montrer aux visiteurs.',
  'themes.library.noThemes': 'Cette boutique n’a pas encore de thème. Importez-en un pour lui donner un site.',
  'themes.library.savedAt': 'Dernier enregistrement : {date}',
  'themes.library.edit': 'Modifier le thème',
  'themes.library.more': 'Plus d’actions',
  'themes.library.moreFor': 'Plus d’actions pour {name}',
  'themes.library.preview': 'Aperçu',
  'themes.library.rename': 'Renommer',
  'themes.library.duplicate': 'Dupliquer',
  'themes.library.download': 'Télécharger le fichier du thème',
  'themes.library.delete': 'Supprimer',
  'themes.library.copyOf': 'Copie de {name}',
  'themes.library.renameTitle': 'Renommer le thème',
  'themes.library.name': 'Nom du thème',
  'themes.library.publishTitle': 'Publier {name} ?',
  'themes.library.publishBody': '{name} devient tout de suite votre thème en ligne. {live} rejoindra vos thèmes en brouillon avec ses modifications.',
  'themes.library.publishFirst': '{name} devient tout de suite votre thème en ligne.',
  'themes.library.deleteTitle': 'Supprimer {name} ?',
  'themes.library.deleteBody': 'Cette action est irréversible. Téléchargez d’abord le fichier du thème si vous pourriez en avoir besoin.',
  'themes.library.published': '{name} est maintenant en ligne.',
  'themes.library.renamed': 'Thème renommé.',
  'themes.library.duplicated': '{name} a été ajouté à vos thèmes en brouillon.',
  'themes.library.deleted': '{name} a été supprimé.',
  'themes.library.working': 'En cours…',
  'themes.upload.title': 'Importer un thème',
  'themes.upload.body': 'Choisissez un fichier ZIP de moins de 50 Mo. Décompressé, il peut contenir 100 Mo et 5 000 fichiers, d’au plus 20 Mo chacun. Le thème est vérifié, puis ajouté à vos brouillons. Les visiteurs ne voient rien avant sa publication.',
  'themes.upload.choose': 'Importer un fichier ZIP',
  'themes.upload.sending': 'Envoi… {percent} %',
  'themes.upload.checking': 'Vérification et ajout du thème…',
  'themes.upload.done': '{name} a été ajouté à vos thèmes en brouillon ({count} fichiers).',
  'themes.upload.warnings': 'Remarques de la vérification : {count}. Le thème fonctionne.',
  'themes.upload.refused': 'Ce thème n’a pas été ajouté',
  'themes.error.generic': 'L’opération a échoué. Réessayez.',
  'themes.error.unreachable': 'Le serveur n’a pas répondu. Vérifiez votre connexion et réessayez.',
  'themes.upload.notKnown':
    'La connexion a été perdue à la toute fin : on ne sait pas si ce thème a été ajouté. Rechargez la page et cherchez-le avant de le renvoyer.',
  'themes.error.notFound': 'Ce thème n’existe plus. Rechargez la page.',
  'themes.error.nameRequired': 'Donnez un nom au thème.',
  'themes.error.nameTooLong': 'Un nom de thème peut comporter au maximum 50 caractères.',
  'themes.error.isLive': 'Le thème en ligne ne peut pas être supprimé. Publiez d’abord un autre thème.',
  'themes.error.tooLarge': 'Ce fichier fait 50 Mo ou plus. Un thème doit faire moins de 50 Mo.',
  'themes.error.wouldBreak': 'Certaines pages ne fonctionneraient plus, donc rien n’a été modifié :',
  'themes.error.nothingToSave': 'Il n’y a rien à enregistrer.',
  'themes.error.templateExists': 'Ce thème contient déjà un modèle portant ce nom.',
  'themes.error.invalid': 'Cette valeur n’est pas autorisée ici.',
  'themes.error.limit': 'Cette section ou ce modèle contient déjà le maximum autorisé.',
  'themes.error.notHere': 'Cette section ne peut pas être utilisée ici.',
  'themes.error.forbidden': 'Vous n’avez pas l’autorisation de modifier les thèmes.',
  'themes.editor.exit': 'Quitter',
  'themes.editor.tab.sections': 'Sections',
  'themes.editor.tab.settings': 'Paramètres du thème',
  'themes.editor.createTemplate': 'Créer un modèle',
  'themes.editor.createTemplate.type': 'Type de page',
  'themes.editor.createTemplate.name': 'Nom',
  'themes.editor.createTemplate.basedOn': 'Basé sur',
  'themes.editor.createTemplate.create': 'Créer le modèle',
  'themes.editor.template.default': '{type} par défaut',
  'themes.editor.template.alternate': '{type} : {name}',
  'themes.editor.template.code': '{name} (code)',
  'themes.editor.type.index': 'Page d’accueil',
  'themes.editor.type.product': 'Produits',
  'themes.editor.type.collection': 'Collections',
  'themes.editor.type.listCollections': 'Liste des collections',
  'themes.editor.type.giftCard': 'Carte cadeau',
  'themes.editor.type.page': 'Pages',
  'themes.editor.type.cart': 'Panier',
  'themes.editor.type.blog': 'Blogs',
  'themes.editor.type.article': 'Articles de blog',
  'themes.editor.type.search': 'Recherche',
  'themes.editor.type.password': 'Mot de passe',
  'themes.editor.type.notFound': 'Page 404',
  'themes.editor.previewing': 'Aperçu de',
  'themes.editor.desktop': 'Aperçu ordinateur',
  'themes.editor.mobile': 'Aperçu mobile',
  'themes.editor.desktop.short': 'Ordinateur',
  'themes.editor.mobile.short': 'Mobile',
  'themes.editor.undo': 'Annuler',
  'themes.editor.redo': 'Rétablir',
  'themes.editor.save': 'Enregistrer',
  'themes.editor.saved': 'Enregistré',
  'themes.editor.unsaved': 'Modifications non enregistrées',
  'themes.editor.discardTitle': 'Abandonner les modifications non enregistrées ?',
  'themes.editor.discardBody': 'Toutes les modifications depuis le dernier enregistrement sont supprimées, sur tous les modèles de ce thème.',
  'themes.editor.keepEditing': 'Continuer la modification',
  'themes.editor.templateArea': 'Modèle',
  'themes.editor.codeOnly': 'Ce modèle est écrit en code : il n’a pas de sections à organiser.',
  'themes.editor.noThemeSettings': 'Ce thème n’a pas de paramètres.',
  'themes.editor.addSectionTo': 'Ajouter une section',
  'themes.editor.addBlockTo': 'Ajouter un bloc',
  'themes.editor.moveSectionUp': 'Monter {name}',
  'themes.editor.moveSectionDown': 'Descendre {name}',
  'themes.editor.hide': 'Masquer {name}',
  'themes.editor.show': 'Afficher {name}',
  'themes.editor.duplicateSection': 'Dupliquer la section',
  'themes.editor.removeSection': 'Supprimer la section',
  'themes.editor.removeBlockLong': 'Supprimer le bloc',
  'themes.editor.noSettings': 'Il n’y a rien à configurer ici.',
  'themes.editor.select': 'Sélectionnez une section ou un bloc pour le modifier. Vous pouvez aussi cliquer dessus dans l’aperçu.',
  'themes.editor.conflictBody': 'Votre dernière modification n’a pas été appliquée et se trouve toujours dans son champ. Copiez-la, rechargez pour voir la dernière version, puis refaites-la.',
  'themes.editor.held': 'Certains réglages ne sont pas enregistrés. Ce que vous avez saisi y est toujours, avec la raison sous chacun.',
  'themes.editor.heldShow': 'Afficher le premier',
  'themes.editor.reload': 'Recharger l’éditeur',
  'themes.editor.unreadableBody': 'Ces éléments ne sont pas configurables car leur schéma n’est pas valide : {names}. Le reste du thème fonctionne.',
  'themes.editor.noPreview': 'Ce modèle ne peut pas être prévisualisé',
  'themes.editor.noPreviewBody': 'Les pages de compte client nécessitent une connexion. Vous pouvez tout de même modifier le modèle.',
  'themes.editor.needs.title': 'Rien à prévisualiser pour l’instant',
  'themes.editor.needs.product': 'Créez un produit pour le voir ici.',
  'themes.editor.needs.collection': 'Créez une collection pour la voir ici.',
  'themes.editor.needs.page': 'Créez une page pour la voir ici.',
  'themes.editor.needs.blog': 'Créez un blog pour le voir ici.',
  'themes.editor.needs.article': 'Créez un article de blog pour le voir ici.',
  'themes.editor.needs.create': 'Créer',
  'themes.editor.hiddenSample': 'Vous seul voyez cet élément. Il n’est pas encore publié.',
  'themes.editor.imageUrl': 'URL de l’image',
  'themes.editor.videoUrl': 'URL de la vidéo',
  'themes.editor.fontFamily': 'Famille de police',
  'themes.editor.entryHandle': 'Identifiant de l’entrée',
  'themes.editor.colorOf': '{label} : choisir une couleur',
  'themes.picker.browse': 'Parcourir',
  'themes.picker.close': 'Fermer',
  'themes.picker.clear': 'Effacer',
  'themes.picker.searching': 'Recherche…',
  'themes.picker.loading': 'Chargement…',
  'themes.picker.typeInstead': 'La recherche a échoué. Vous pouvez toujours saisir l’identifiant ci-dessus.',
  'themes.picker.of': '{count} sur {limit}',
  'themes.picker.full': 'Vous avez ajouté le maximum prévu pour cette section ({limit}).',
  'themes.picker.earlier': 'Avancer {name}',
  'themes.picker.later': 'Reculer {name}',
  'themes.picker.remove': 'Retirer {name}',
  'themes.picker.product.handle': 'Identifiant du produit',
  'themes.picker.product.search': 'Rechercher des produits par nom ou identifiant',
  'themes.picker.product.none': 'Cette boutique n’a pas encore de produits.',
  'themes.picker.product.noMatch': 'Aucun produit ne correspond à « {term} ».',
  'themes.picker.product.add': 'Ajouter un produit',
  'themes.picker.collection.handle': 'Identifiant de la collection',
  'themes.picker.collection.search': 'Rechercher des collections par nom ou identifiant',
  'themes.picker.collection.none': 'Cette boutique n’a pas encore de collections.',
  'themes.picker.collection.noMatch': 'Aucune collection ne correspond à « {term} ».',
  'themes.picker.collection.add': 'Ajouter une collection',
  'themes.picker.page.handle': 'Identifiant de la page',
  'themes.picker.page.search': 'Rechercher des pages par titre ou identifiant',
  'themes.picker.page.none': 'Cette boutique n’a pas encore de pages.',
  'themes.picker.page.noMatch': 'Aucune page ne correspond à « {term} ».',
  'themes.picker.page.add': 'Ajouter une page',
  'themes.picker.blog.handle': 'Identifiant du blog',
  'themes.picker.blog.search': 'Rechercher des blogs par titre ou identifiant',
  'themes.picker.blog.none': 'Cette boutique n’a pas encore de blogs.',
  'themes.picker.blog.noMatch': 'Aucun blog ne correspond à « {term} ».',
  'themes.picker.blog.add': 'Ajouter un blog',
  'themes.picker.article.handle': 'Identifiant du blog/de l’article',
  'themes.picker.article.search': 'Rechercher des articles par titre ou identifiant',
  'themes.picker.article.none': 'Cette boutique n’a pas encore d’articles de blog.',
  'themes.picker.article.noMatch': 'Aucun article de blog ne correspond à « {term} ».',
  'themes.picker.article.add': 'Ajouter un article de blog',
  'themes.picker.menu.handle': 'Identifiant du menu',
  'themes.picker.menu.search': 'Rechercher des menus par titre ou identifiant',
  'themes.picker.menu.none': 'Cette boutique n’a pas encore de menus.',
  'themes.picker.menu.noMatch': 'Aucun menu ne correspond à « {term} ».',
  'themes.picker.menu.add': 'Ajouter un menu',
  // --- end theme library and editor

  // Le générateur de conditions (**B82-038**).
  'collection.section.conditions': 'Les produits doivent correspondre à',
  'collection.section.exclusions': 'Mais exclure les produits correspondant à',
  'collection.match.all': 'toutes les conditions',
  'collection.match.any': 'au moins une condition',
  'collection.condition.field': 'Champ',
  'collection.condition.operator': 'Condition',
  'collection.condition.value': 'Valeur',
  'collection.condition.add': 'Ajouter une condition',
  'collection.condition.remove': 'Retirer',
  'collection.condition.minorUnits': 'En centièmes : 1000 correspond à 10,00',
  'collection.condition.none':
    'Sans condition, cette collection reste manuelle : vous en choisissez les produits vous-même.',
  'collection.condition.field.title': 'Titre du produit',
  'collection.condition.field.type': 'Type de produit',
  'collection.condition.field.tag': 'Étiquette',
  'collection.condition.field.compareAtPrice': 'Prix de comparaison',
  'collection.condition.field.inventoryQuantity': 'Quantité en stock',
  'collection.exclusion.add': 'Ajouter une exclusion',
  'collection.exclusion.precedence':
    'Une exclusion l’emporte toujours. Un produit visé par une exclusion est écarté, quel que soit le nombre de conditions qu’il remplit par ailleurs.',
  /**
   * Des opérateurs invariables, et c’est délibéré (**B77-002**).
   *
   * « est égal à » s’accorde avec le champ de la ligne — « Titre du produit »
   * est masculin, « Quantité en stock » est féminin — et le sélecteur ne peut
   * pas savoir lequel. « correspond à », « contient », « plus de » ne
   * s’accordent avec rien : une seule chaîne reste juste pour les sept champs.
   */
  'collection.operator.equals': 'correspond à',
  'collection.operator.notEquals': 'ne correspond pas à',
  'collection.operator.contains': 'contient',
  'collection.operator.notContains': 'ne contient pas',
  'collection.operator.startsWith': 'commence par',
  'collection.operator.endsWith': 'se termine par',
  'collection.operator.greaterThan': 'plus de',
  'collection.operator.lessThan': 'moins de',
  'collection.type.automated.note':
    'Les membres viennent des conditions. Ajouter un produit directement est refusé : l’appartenance aurait deux sources de vérité.',
  'collection.type.manual.note':
    'Vous en choisissez les membres. Ajouter une condition rend cette collection automatique.',
  'article.seo.fieldTitle': 'Titre de l’article',
  'page.field.body': 'Contenu',
  'page.field.handle': 'Identifiant d’URL',
  'article.field.title': 'Titre',
  'article.field.body': 'Contenu',
  'article.field.excerpt': 'Extrait',
  'article.field.handle': 'Identifiant d’URL',
  'product.timeline.failed': 'Ce commentaire n’a pas pu être enregistré.',
  'product.metafields.title': 'Champs personnalisés',
  'product.metafields.none': 'Cette boutique n’a pas encore défini de champs personnalisés pour les produits.',
  'product.metafields.save': 'Enregistrer les champs personnalisés',
  'product.metafields.saved': 'Champs personnalisés enregistrés',
  'product.metafields.failed': 'Ces champs personnalisés n’ont pas pu être enregistrés.',
  'settings.general.languages': 'Langues',
  'settings.general.languages.help':
    'Les langues dans lesquelles cette boutique publie. Ce que vous écrivez peut être traduit dans chacune d’elles.',
  'settings.general.languages.default': 'par défaut',
  'product.translations.title': 'Traductions',
  'product.translations.none':
    'Cette boutique publie uniquement en {language}. Ajoutez une autre langue dans les paramètres pour traduire ce produit.',
  'collection.translations.none':
    'Cette boutique publie uniquement en {language}. Ajoutez une autre langue dans les paramètres pour traduire cette collection.',
  'page.translations.none':
    'Cette boutique publie uniquement en {language}. Ajoutez une autre langue dans les paramètres pour traduire cette page.',
  'article.translations.none':
    'Cette boutique publie uniquement en {language}. Ajoutez une autre langue dans les paramètres pour traduire cet article.',
  'product.translations.save': 'Enregistrer les traductions',
  'product.translations.saved': 'Traductions enregistrées',
  'translation.address.fanOutWritten':
    'Traductions enregistrées. {written} anciennes adresses redirigent maintenant vers les nouvelles.',
  'translation.address.fanOutPartial':
    'Traductions enregistrées. {written} anciennes adresses redirigent maintenant vers les nouvelles ; {skipped} ont été laissées telles quelles, car vous avez déjà une redirection pour elles.',
  'product.translations.failed': 'Ces traductions n’ont pas pu être enregistrées.',
  'product.seo.save': 'Enregistrer la fiche de recherche',
  'product.seo.saved': 'Fiche de recherche enregistrée',
  'product.seo.failed': 'Impossible d’enregistrer la fiche de recherche.',
  'partnerStores.title': 'Boutiques clientes',
  'partnerStores.empty.title': 'Aucune boutique cliente',
  'partnerStores.empty.body':
    'Demandez l’accès à un marchand ci-dessous, ou créez une boutique de développement pour travailler.',
  'partnerStores.builtByYou': 'Vous avez créé cette boutique',
  'partnerStores.open': 'Ouvrir',
  'partnerStores.hand': 'Transférer au client',
  'partnerStores.hand.title': 'Transférer cette boutique à votre client',
  'partnerStores.hand.warning': 'Vous perdez votre accès permanent',
  'partnerStores.hand.confirm': 'Transférer',
  'partnerStores.cancel': 'Annuler',
  'partnerStores.failed': 'Impossible d’envoyer',
  'partnerStores.requestSent': 'Demande envoyée',
  'partnerStores.dev.title': 'Créer une boutique de développement',
  'partnerStores.dev.body':
    'La vôtre, sans rien demander à personne. Transférez-la au client lorsqu’elle est prête.',
  'partnerStores.dev.action': 'Créer la boutique de développement',
  'partnerStores.dev.name': 'Nom de la boutique',
  'partnerStores.dev.address': 'Adresse',
  'partnerStores.dev.address.help':
    'Lettres minuscules, chiffres et tirets. C’est l’URL de la boutique.',
  'partnerStores.ask.title': 'Demander l’accès à un marchand',
  'partnerStores.ask.action': 'Envoyer la demande',
  'partnerStores.ask.address': 'Adresse de la boutique',
  'partnerStores.ask.address.placeholder': 'acme-us',
  'partnerStores.ask.address.help':
    'L’identifiant sur lequel répond leur boutique — le marchand le connaît. Un identifiant de boutique fonctionne aussi.',
  'partnerStores.ask.access': 'Accès demandé',
  'partnerApps.title': 'Applications',
  'partnerApps.empty.title': 'Aucune application',
  'partnerApps.empty.body':
    'Une application est un logiciel que vous écrivez et que les marchands installent dans leur boutique.',
  'partnerApps.health': 'Santé de l’API',
  'partnerApps.versions': 'Versions',
  'partnerApps.functions': 'Fonctions',
  'partnerApps.publish': 'Publier',
  'partnerApps.register.title': 'Enregistrer une application',
  'partnerApps.register.action': 'Enregistrer',
  'partnerApps.register.scopes': 'Ce qu’elle demande aux marchands',
  'partnerApps.failed': 'Impossible d’enregistrer',
  'partnerApps.secret.title': 'Copiez la clé secrète maintenant',
  'partnerApps.field.name': 'Nom',
  'partnerApps.field.handle': 'Identifiant',
  'partnerApps.field.handle.help': 'Lettres minuscules, chiffres et tirets.',
  'partnerApps.field.redirect': 'URL de redirection',
  'partnerApps.field.redirect.help':
    'Comparée à l’identique, enregistrez donc chaque callback utilisé. En https, sauf sur localhost.',
  'createOrg.title': 'Créer une organisation partenaire',
  'createOrg.back': 'Retour',
  'createOrg.next': 'Suivant',
  'createOrg.notOwner': 'Vous n’êtes ni propriétaire ni responsable de l’entreprise ?',
  'createOrg.joinTeam': 'Rejoindre une équipe existante',
  'createOrg.agree': 'J’ai lu et j’accepte l’accord du programme partenaire',
  'createOrg.focus': 'Activité principale',
  'createOrg.location': 'Où se situe votre entreprise ?',
  'createOrg.country': 'Pays/région',
  'createOrg.state': 'État ou région',
  'createOrg.state.help': 'Facultatif. Certains pays l’exigent pour la fiscalité.',
  'createOrg.contact': 'Ajoutez les coordonnées de votre entreprise',
  'createOrg.businessName': 'Nom de l’entreprise',
  'createOrg.jobTitle': 'Fonction',
  'createOrg.website': 'Site web',
  'createOrg.website.placeholder': 'https://',
  'product.field.title': 'Titre',
  'product.field.description': 'Description',
  'product.field.price': 'Prix',
  'product.field.compareAt': 'Prix barré',
  'product.field.productType': 'Type de produit',
  'product.field.vendor': 'Fournisseur',
  'product.field.handle': 'Identifiant d’URL',
  'product.field.handle.help':
    'Le modifier enregistre automatiquement une redirection 301, afin que les liens existants continuent de fonctionner.',
  'product.field.status': 'Statut',
  'product.field.onlineStore': 'Boutique en ligne',
  'product.metafields.category': 'Métachamps de catégorie',
  'variants.options.title': 'Options',
  'variants.options.add': 'Ajouter une option',
  'variants.options.save': 'Enregistrer les options',
  'variants.options.discard': 'Abandonner',
  'variants.options.name': 'Nom de l’option',
  'variants.options.namePlaceholder': 'Taille',
  'variants.options.addValue': 'Ajouter une valeur',
  'variants.options.valuePlaceholder': 'Petit',
  'variants.title': 'Variantes',
  'variants.save': 'Enregistrer les variantes',
  'variants.column.variant': 'Variante',
  'variants.column.price': 'Prix',
  'variants.column.available': 'Disponible',
  'variants.remove': 'Supprimer',
  'variants.failed': 'Impossible d’enregistrer',
  'twoStep.title': 'Authentification en deux étapes',
  'twoStep.subtitle': 'Un code depuis votre téléphone en plus de votre mot de passe.',
  'twoStep.enrol.help':
    'Ajoutez cette clé à votre application d’authentification, puis saisissez le code à six chiffres qu’elle affiche.',
  'twoStep.codes.saved': 'Je les ai enregistrés',
  'twoStep.codes.new': 'Nouveaux codes de récupération',
  'twoStep.codes.saveNow': 'Enregistrez-les maintenant',
  'twoStep.codes.warning':
    'C’est la seule fois où ces codes sont affichés. Chacun ne fonctionne qu’une fois, et ils vous permettent d’entrer si vous perdez votre téléphone.',
  'twoStep.on': 'Activée',
  'twoStep.off': 'Désactivée',
  'twoStep.codes.issue': 'Générer de nouveaux codes',
  'twoStep.turnOn': 'Activer',
  'twoStep.turnOff': 'Désactiver',
  'twoStep.turnOff.help': 'Saisissez votre mot de passe pour désactiver l’authentification en deux étapes.',
  'twoStep.codes.new.help': 'Saisissez votre mot de passe pour obtenir de nouveaux codes de récupération. Les anciens ne fonctionneront plus.',
  'twoStep.cancel': 'Annuler',
  'twoStep.field.code': 'Code à six chiffres',
  'twoStep.field.password': 'Mot de passe actuel',
  'request.status.notMutable': 'Une demande {status} ne peut pas être modifiée.',
  'blog.title.required': 'Un blog a besoin d’un titre — c’est l’en-tête que voient les lecteurs.',
  'blog.title.tooLong': 'Ce titre dépasse {max} caractères.',
  'blog.handle.taken': 'Un autre blog occupe déjà {handle}.',
  'blog.commentPolicy.unknown': 'Indiquez si les commentaires sont désactivés, modérés ou ouverts.',
  'blog.move.sameBlog': 'Choisissez un autre blog vers lequel déplacer les articles.',
  'blog.delete.hasPost': 'Ce blog contient encore 1 article. Déplacez-le vers un autre blog ou supprimez-le d’abord.',
  'blog.delete.hasPosts': 'Ce blog contient encore {count} articles. Déplacez-les vers un autre blog ou supprimez-les d’abord.',
  'blog.conflict': 'Une autre personne a modifié ce blog. Rechargez-le avant d’enregistrer à nouveau.',
  'blogPost.conflict': 'Une autre personne a modifié cet article. Rechargez-le avant d’enregistrer à nouveau.',
  'content.choice.invalid': 'Répondez par oui ou par non.',
  'content.field.unknown': '« {field} » ne peut pas être enregistré ici. Rien n’a été modifié.',
  'content.list.invalid': 'Une liste est attendue ici. Rien n’a été modifié.',
  'content.pageStatus.separate': 'Affichez ou masquez la page séparément. Enregistrer son contenu ne change pas qui peut la voir.',
  'content.pageStatus.invalid': 'Choisissez visible ou masquée.',
  'content.templateSuffix.invalid': 'Un nom de modèle ne peut contenir que des lettres, des chiffres, des traits d’union et des traits de soulignement.',
  'content.publishDate.invalid': 'Cette date est illisible. Choisissez une date et une heure.',
  'blogPost.blog.missing': 'Ce blog n’existe plus. Choisissez-en un autre.',
  'blogPost.author.unknown': 'Cette personne ne travaille pas pour cette boutique.',
  'blogPost.image.unknown': 'Choisissez une image parmi les fichiers de cette boutique.',
  'blogPost.tag.tooLong': 'Une balise ne peut pas dépasser {max} caractères.',
  'blogPost.tags.tooMany': 'Un article ne peut pas avoir plus de {max} balises.',
  'blogPost.bulk.action': 'Choisissez une action, et une balise si l’action en demande une.',
  'blogPost.bulk.size': 'Choisissez entre 1 et {max} articles.',
  'blogPost.visibility.unknown': 'Choisissez visible, masqué ou programmé.',
  // Blog comments
  'comments.title': 'Commentaires',
  'comments.singular': 'commentaire',
  'comments.plural': 'commentaires',
  'comments.manage': 'Gérer les commentaires',
  'comments.views.all': 'Tous',
  'comments.status.pending': 'Non approuvé',
  'comments.status.published': 'Approuvé',
  'comments.status.spam': 'Indésirable',
  'comments.status.removed': 'Supprimé',
  'comments.column.comment': 'Commentaire',
  'comments.column.author': 'Auteur',
  'comments.column.post': 'Article de blog',
  'comments.column.status': 'Statut',
  'comments.column.date': 'Date',
  'comments.author.withEmail': '{name} ({email})',
  'comments.action.approve': 'Approuver',
  'comments.action.spam': 'Marquer comme indésirable',
  'comments.action.notSpam': 'Retirer des indésirables',
  'comments.action.delete': 'Supprimer les commentaires',
  'comments.action.deleteOne': 'Supprimer le commentaire',
  'comments.delete.title.one': 'Supprimer ce commentaire ?',
  'comments.delete.title.many': 'Supprimer {count} commentaires ?',
  'comments.delete.body': 'Cette action est irréversible. Le commentaire et les coordonnées de son auteur sont effacés.',
  'comments.delete.confirm': 'Supprimer',
  'comments.delete.cancel': 'Annuler',
  'comments.failed': 'Cette modification n’a pas pu être enregistrée.',
  'comments.conflict': 'Une autre personne a modifié ce commentaire. Rechargez la page pour voir son statut actuel.',
  'comments.partial': '{failed} commentaires sur {total} n’ont pas pu être modifiés. Ils ont peut-être déjà été supprimés.',
  'comments.done.approve': 'Commentaire approuvé. Il est maintenant visible sur votre blog.',
  'comments.done.spam': 'Commentaire marqué comme indésirable. Il n’est pas visible sur votre blog.',
  'comments.done.notSpam.pending': 'Ce commentaire n’est plus indésirable. Approuvez-le pour l’afficher sur votre blog.',
  'comments.done.notSpam.published': 'Ce commentaire n’est plus indésirable. Il est visible sur votre blog.',
  'comments.detail.title': 'Commentaire de {name}',
  'comments.detail.viewPost': 'Voir sur votre blog',
  'comments.detail.openPost': 'Ouvrir l’article',
  'comments.detail.postDeleted': 'Cet article n’est plus disponible.',
  'comments.detail.browser': 'Navigateur',
  'comments.detail.history': 'Historique',
  'comments.check.title': 'Détection automatique des indésirables',
  'comments.check.none': 'Rien de suspect n’a été trouvé.',
  'comments.check.spam': 'Classé automatiquement comme indésirable : {score} points, le seuil étant de {threshold}.',
  'comments.check.clear': 'Non classé comme indésirable : {score} points, le seuil étant de {threshold}.',
  'comments.check.line': '{reason} (+{points})',
  'comments.check.rule.honeypot': 'Un champ caché, invisible pour les visiteurs, a été rempli',
  'comments.check.rule.fast': 'Envoyé moins de trois secondes après l’affichage de la page',
  'comments.check.rule.links': 'Liens dans le commentaire : {count}',
  'comments.check.rule.onlyLinks': 'Le commentaire ne contient que des liens',
  'comments.check.rule.markup': 'Contient du code de lien',
  'comments.check.rule.nameLink': 'Le nom contient un lien',
  'comments.check.rule.phrases': 'Expressions courantes dans les indésirables : {count}',
  'comments.check.rule.repeated': 'Même texte sur d’autres articles au cours des 7 derniers jours : {count}',
  'comments.check.rule.sender': 'Commentaires de la même adresse marqués comme indésirables au cours des 30 derniers jours : {count}',
  'comments.history.visitor': 'Envoyé par le visiteur',
  'comments.history.changed': 'Passé de « {from} » à « {to} »',
  'error.page.comments': 'Commentaires',
  'error.resource.comments': 'les commentaires',
  'error.resource.comment': 'ce commentaire',

  'blogs.title': 'Blogs',
  'blogs.manage': 'Gérer les blogs',
  'blogs.subtitle': 'Les blogs qui regroupent vos articles, et leur nom.',
  // « Aucun blog » / « Le premier » agree with `blog`, which is masculine, and
  // nothing here agrees with the reader (**B77-002**).
  'blogs.empty': 'Aucun blog pour l’instant. Le premier est créé dès que vous écrivez un article.',
  'blogs.field.title': 'Titre',
  'blogs.field.handle': 'Identifiant d’URL',
  'blogs.field.handle.help':
    'Un blog est publié à /blogs/{handle}. Le déplacer change l’URL et n’est pas modifiable ici pour l’instant.',
  'blogs.save': 'Enregistrer le blog',
  'blogs.saved': 'Blog enregistré',
  'blogs.failed': 'Ce blog n’a pas pu être enregistré.',
  'blogs.posts': 'Articles de blog',
  'blog.translations.none':
    'Cette boutique publie uniquement en {language}. Ajoutez une autre langue dans les paramètres pour traduire ce blog.',
  'policy.notWritten':
    'Cette politique n’a pas encore été rédigée — rédigez-la avant de la traduire.',
  'policy.kind.refund': 'Politique de remboursement',
  'policy.kind.privacy': 'Politique de confidentialité',
  'policy.kind.terms_of_service': 'Conditions d’utilisation',
  'policy.kind.shipping': 'Politique d’expédition',
  'policy.kind.subscription': 'Politique d’abonnement',
  'policy.kind.contact': 'Coordonnées',
  'policy.translations.none':
    'Cette boutique publie uniquement en {language}. Ajoutez une autre langue dans les paramètres pour traduire cette politique.',
  'settings.policies.translations': 'Traductions',
  'settings.policies.field.title': 'Titre',
  'settings.policies.field.body': 'Contenu',
  'translation.locale.notPublished':
    'Cette boutique ne publie pas en {locale}. Ajoutez cette langue dans les paramètres avant de traduire.',
  'translation.locale.isSource': '{locale} est la langue dans laquelle cette fiche est déjà rédigée.',
  'translation.field.notTranslatable': '{field} n’est pas un champ traduisible pour cette fiche.',
  'request.status.transitionNotAllowed': 'Une demande ne peut pas passer de {from} à {to}.',
  'request.status.cannotSendQuote': 'Une demande {status} ne peut pas être chiffrée.',
  'requests.failed': 'Cela n’a pas fonctionné.',
  'requests.conflict': '{detail} Rechargez pour voir la version actuelle.',
  'request.status.notQuoted':
    'Une demande {status} ne peut pas être acceptée — seule une demande chiffrée le peut.',
  'request.quote.expired': 'Ce devis a expiré. Envoyez-en un nouveau pour l’accepter.',
  'request.lines.notAllPriced':
    '{unpriced} ligne(s) doivent encore être chiffrées avant l’envoi du devis.',
  'request.contact.required': 'Ajoutez un client ou une adresse e-mail de contact.',
  'request.lines.required': 'Une demande soumise doit comporter au moins une ligne.',
  'request.lines.tooMany': 'Une demande peut contenir au plus {max} lignes.',
  'request.lines.duplicateProduct':
    'Ce produit figure déjà sur cette demande — modifiez plutôt sa quantité.',
  'request.lines.unknownLine': 'Cette ligne ne figure pas sur cette demande.',
  'request.lines.quantityWhole':
    'La quantité pour « {title} » doit être un nombre entier, au moins 1.',
  'request.lines.quantityImplausible': 'La quantité pour « {title} » dépasse {max}.',
  'request.lines.currencyMismatch': '« {title} » est libellé en {priced}, et non en {expected}.',
  'request.lines.quoteCurrencyMismatch': 'Le devis pour « {title} » doit être en {expected}.',
  'request.lines.negativePrice': '« {title} » ne peut pas avoir un prix négatif.',
  'request.lines.negativeQuote': 'Le devis pour « {title} » ne peut pas être négatif.',
  'request.quoteExpiresAt.required':
    'Un devis doit avoir une date d’expiration — un devis sans fin est un tarif.',
  'request.price.malformed': 'Un prix doit ressembler à { amount: "19.99", currency: "USD" }.',
  'request.quote.blockedByApp': '{reason}',
  'request.status.draft': 'brouillon',
  'request.status.submitted': 'soumise',
  'request.status.quoted': 'chiffrée',
  'request.status.accepted': 'acceptée',
  'request.status.declined': 'refusée',
  'request.status.expired': 'expirée',
  'request.status.cancelled': 'annulée',
  'themes.title': 'Thèmes',
  'themes.add.title': 'Ajouter un thème',
  'themes.live': 'En ligne',
  'themes.notLive': 'Hors ligne',
  'themes.customise': 'Personnaliser',
  'themes.publish': 'Publier',
  'themes.onlyOne':
    'Tous les thèmes de cette boutique sont en ligne, ou il n’y en a pas d’autres pour l’instant.',
  'themes.loadFailed': 'Impossible de charger les thèmes',
  'themes.stopped.title': 'Certaines pages ne peuvent pas être affichées',
  'themes.stopped.body':
    'Avec votre thème en ligne, les visiteurs voient la dernière copie valide de la page ou, à défaut, une erreur. Corrigez le fichier et la page reviendra d’elle-même.',
  'themes.stopped.time': '{theme} : le rendu de {template} a pris trop de temps.',
  'themes.stopped.memory': '{theme} : {template} a utilisé trop de mémoire.',
  'themes.stopped.size': '{theme} : {template} produit une page trop volumineuse.',
  'themes.stopped.crash': '{theme} : {template} a empêché le rendu de la page.',
  'themes.stopped.where': 'Le rendu en était à {where}.',
  'themes.editor.openFailed': 'L’éditeur n’a pas pu s’ouvrir',
  'themes.editor.chooseSection': 'Choisissez une section à gauche pour la configurer.',
  'themes.editor.noSchema.lead': 'Ce thème n’a pas de schéma pour',
  'themes.editor.noSchema.tail': 'il n’y a donc rien à configurer.',
  'themes.editor.dirty':
    'Modifications non enregistrées. Les clients voient toujours le thème publié.',
  'themes.editor.discard': 'Abandonner',
  'themes.editor.discardFailed': 'Ces modifications n’ont pas pu être abandonnées.',
  'themes.editor.hidden': 'Masquée',
  'themes.editor.noSections': 'Ce thème ne propose aucune section pour ce modèle.',
  'themes.editor.blocks': 'Blocs',
  'themes.editor.publishFailed':
    'La publication a échoué. Vos modifications restent enregistrées en brouillon.',
  'themes.editor.conflict': 'Quelqu’un d’autre a modifié ce modèle',
  'themes.editor.unreadable': 'Certaines sections n’ont pas pu être lues',
  'themes.editor.template': 'Modèle',
  'themes.editor.preview': 'Aperçu de la boutique',
  'themes.editor.updatingPreview': 'Mise à jour de l’aperçu',
  'themes.editor.addSection': 'Ajouter une section',
  'themes.editor.addBlock': 'Ajouter un bloc',
  'themes.editor.moveUp': 'Déplacer le bloc vers le haut',
  'themes.editor.moveDown': 'Déplacer le bloc vers le bas',
  'themes.editor.removeBlock': 'Supprimer le bloc',
  'themes.notPublished': 'Non publié',
  'themes.remove': 'Supprimer',
  'themes.editor.unknownSetting.lead': 'Ce thème utilise un paramètre',
  'themes.editor.unknownSetting.tail':
    'que cet éditeur affiche pour l’instant en texte brut.',
  'themes.partner.subtitle': 'Les thèmes que cette organisation propose aux marchands',
  'themes.partner.empty.title': 'Aucune annonce de thème',
  'themes.partner.empty.body':
    'La publication de thèmes ne fait pas encore partie de cette installation. Rien n’a été soumis, et il n’existe pas de file de revue pour cela.',
  'settings.section.general': 'Général',
  'settings.section.plan': 'Forfait',
  'settings.section.billing': 'Facturation',
  'settings.section.payments': 'Paiements',
  'settings.section.checkout': 'Paiement',
  'settings.section.customer_accounts': 'Comptes clients',
  'settings.section.shipping': 'Expédition et livraison',
  'settings.section.taxes': 'Taxes et droits',
  'settings.section.locations': 'Emplacements',
  'settings.section.markets': 'Marchés',
  'settings.section.apps': 'Applications',
  'settings.section.sales_channels': 'Canaux de vente',
  'settings.section.domains': 'Domaines',
  'settings.section.customer_events': 'Événements clients',
  'settings.section.notifications': 'Notifications',
  'settings.section.custom_data': 'Métachamps et métaobjets',
  'settings.section.languages': 'Langues',
  'settings.section.privacy': 'Confidentialité client',
  'settings.section.policies': 'Politiques',
  'settings.section.organization-details': 'Organisation',
  'settings.section.organization-account': 'Utilisateurs',
  'settings.source.store': 'Défini pour cette boutique',
  'settings.source.platform': 'Hérité de la valeur par défaut de la plateforme',
  'settings.source.environment': 'Défini par ce déploiement',
  'settings.source.default': 'Valeur par défaut du module',
  'settings.notStored': 'Pas encore enregistré — aucun module ne déclare ce paramètre.',
  'settings.resetInherited': 'Rétablir la valeur héritée',
  'settings.saveFailed.title': 'Impossible d’enregistrer',
  'settings.saveFailed': 'Impossible d’enregistrer ce paramètre',
  'partnerAccess.title': 'Accès partenaire',
  'partnerAccess.failed.title': 'Impossible de terminer',
  'partnerAccess.subtitle':
    'Les agences et développeurs que vous avez laissés entrer dans cette boutique. L’accès est accordé par vous, au niveau que vous choisissez, et vous pouvez le retirer à tout moment — un partenaire ne peut pas modifier ce qui lui a été donné.',
  'partnerAccess.empty': 'Aucun partenaire n’a accès à cette boutique, et aucun ne l’a demandé.',
  'partnerAccess.status.requested': 'Demandé',
  'partnerAccess.builtThisStore': 'A créé cette boutique',
  'partnerAccess.level.full': 'un accès complet',
  'partnerAccess.level.limited': 'un accès limité',
  'partnerAccess.asking': 'Demande {level}',
  'partnerAccess.removed': 'Accès retiré',
  'partnerAccess.hasFull': 'Accès complet à cette boutique',
  'partnerAccess.permissions.one': '1 permission',
  'partnerAccess.permissions.many': '{count} permissions',
  'partnerAccess.choose': 'Choisir ce à quoi ils accèdent',
  'partnerAccess.remove': 'Retirer',
  'partnerAccess.removedByStore': 'Accès retiré par la boutique.',
  'partnerAccess.theyAsked':
    'Ils ont demandé {level}. C’est vous qui décidez ce qu’ils obtiennent réellement — accorder moins que demandé est normal.',
  'partnerAccess.grantThese': 'Accorder ceci',
  'partnerAccess.grantThese.counted': 'Accorder ceci ({count})',
  'partnerAccess.grantFull': 'Accorder un accès complet',
  'partnerAccess.cancel': 'Annuler',
  'partnerAccess.reason': 'Motif du retrait d’accès',
  'partnerAccess.reason.help':
    'Enregistré au dossier du partenaire, pour qu’une question ultérieure sur la perte d’accès ait une réponse.',
  'staff.title': 'Personnel',
  'staff.subtitle':
    'Les personnes disposant d’un identifiant pour cette boutique. Ce que chacune peut faire découle de ses rôles.',
  'staff.empty': 'Personne n’a encore reçu l’accès à cette boutique.',
  'staff.noStore':
    'Aucun accès à une boutique',
  'staff.noStore.help':
    'Cette personne a un compte ici, mais ne peut entrer dans aucune boutique. Donnez-lui un accès, ou retirez-la.',
  'staff.wholeOrganization':
    'Toute l’organisation',
  'staff.inStore':
    '{store} : {role}',
  'staff.give':
    'Donner un accès',
  'staff.change':
    'Modifier l’accès',
  'staff.removeStore':
    'Retirer de la boutique',
  'staff.removeStore.label':
    'Retirer {name} de {store}',
  'staff.removeStore.title':
    'Retirer {name} de {store} ?',
  'staff.removeStore.body':
    'Cette personne perd immédiatement l’accès à cette boutique et en est déconnectée. Ses autres boutiques ne changent pas.',
  'staff.removeStore.done':
    '{name} ne peut plus entrer dans {store}.',
  'staff.remove.title':
    'Retirer {name} ?',
  'staff.remove.body':
    'Cette personne perd immédiatement l’accès à toutes les boutiques de cette organisation et est déconnectée partout. Ce qu’elle a écrit est conservé.',
  'staff.withdrawn':
    'L’invitation envoyée à {email} a été retirée. Son lien ne fonctionne plus.',
  'staff.access.title':
    'Accès de {name}',
  'staff.access.save':
    'Enregistrer l’accès',
  'staff.access.saved':
    'L’accès de {name} a été enregistré.',
  'staff.access.savedLost':
    'L’accès de {name} a été enregistré. Cette personne ne peut plus entrer dans : {stores}.',
  'staff.access.replaces':
    'Le rôle choisi s’applique dans toutes les boutiques cochées.',
  'staff.access.replacesOrganization':
    'Cette personne peut aujourd’hui travailler dans toute l’organisation. Votre choix remplace cet accès : elle perd toutes les boutiques non cochées.',
  'staff.access.chooseRole':
    'Choisissez un rôle',
  'staff.access.organizationRole':
    '{role} (toute l’organisation)',
  'staff.access.organization.title':
    'Ce rôle couvre toute l’organisation',
  'staff.access.organization.body':
    'Il s’applique à toutes les boutiques, y compris celles ouvertes plus tard, et donne accès aux paramètres de l’organisation.',
  'staff.access.organization.confirm':
    'Donner accès à toute l’organisation',
  'staff.access.stores':
    'Boutiques accessibles',
  'staff.access.stores.help':
    'Cette personne ne peut entrer que dans les boutiques cochées. Une boutique ouverte plus tard n’est pas incluse.',
  'staff.access.stores.change':
    'Cette personne perd toute boutique décochée, sauf si vous gardez son accès actuel. Une boutique ouverte plus tard n’est pas incluse.',
  'staff.access.now':
    'Actuellement : {roles}',
  'staff.access.loses':
    'Cette personne perd cette boutique à l’enregistrement.',
  'staff.access.keep':
    'Garder son accès actuel à {store} : {roles}',
  'staff.access.none':
    'Aucune boutique n’est cochée : il n’y a rien à enregistrer. Pour retirer toutes les boutiques, retirez cette personne.',
  'staff.access.noneButKept':
    'Aucune boutique n’est cochée pour le rôle choisi. Pour ne retirer que ces boutiques, retirez-les une par une.',
  'staff.access.allStores':
    'Tout sélectionner',
  'staff.role.blog-author':
    'Auteur du blog',
  'staff.role.blog-author.help':
    'Rédige et modifie des brouillons de pages et d’articles, et ajoute des images. Ne peut ni publier, ni modifier ce qui est déjà en ligne, ni modérer les commentaires.',
  'staff.role.content-editor':
    'Éditeur de contenu',
  'staff.role.content-editor.help':
    'Tout ce que peut faire un auteur du blog, avec la publication, la modification de ce qui est en ligne, y compris les menus, les blogs et les politiques, et la modération des commentaires.',
  'staff.role.store-administrator':
    'Administrateur de boutique',
  'staff.role.store-administrator.help':
    'Gère les boutiques choisies : contenu, design, paramètres, applications et leurs utilisateurs. N’intervient ni sur l’organisation, ni sur ses autres boutiques, ni sur sa facturation.',
  'staff.error.lastOwner':
    'Cette personne est la seule propriétaire de l’organisation. Donnez d’abord ce rôle à quelqu’un d’autre.',
  'staff.error.lastAdministrator':
    'Cette personne est la seule à administrer une boutique : son accès ne peut pas être retiré.',
  'staff.error.notManager':
    'Vous ne gérez pas l’équipe ici.',
  'staff.error.role':
    'Choisissez ce que cette personne pourra faire.',
  'staff.error.reachesOrganization':
    'Le rôle {role} couvre toute l’organisation. Confirmez-le, ou choisissez un autre rôle.',
  'staff.error.stores':
    'Choisissez au moins une boutique.',
  'staff.error.organizationNotYours':
    'Seule une personne qui gère toute l’organisation peut donner cet accès.',
  'staff.error.changedMeanwhile':
    'Quelqu’un d’autre a modifié l’accès de cette personne entre-temps. Rien n’a été enregistré. Fermez cette fenêtre et vérifiez de nouveau.',
  'staff.error.storeNotYours':
    'Vous ne pouvez modifier l’accès qu’aux boutiques dont vous gérez l’équipe.',
  'staff.error.roleAboveYou':
    'Le rôle {role} permet plus que ce que vous pouvez faire : vous ne pouvez pas le donner.',
  'staff.error.personAboveYou':
    'Cette personne peut faire plus que vous : vous ne pouvez pas modifier son accès.',
  'staff.error.self':
    'Vous ne pouvez pas modifier votre propre accès. Demandez à une autre personne qui administre la boutique.',
  'staff.error.notHere':
    'Cette personne ne travaille plus ici. Rechargez la page.',
  'staff.error.holdsOrganization':
    'Le rôle de cette personne couvre toute l’organisation. Utilisez « Modifier l’accès » pour choisir ses boutiques.',
  'staff.error.email':
    'Saisissez l’adresse e-mail à inviter.',
  'staff.error.alreadyHere':
    'Cette personne travaille déjà ici. Modifiez plutôt son accès dans la liste.',
  'staff.error.alreadyInvited':
    'Cette personne a déjà été invitée. Retirez d’abord l’invitation pour en envoyer une nouvelle.',
  'staff.error.notSent':
    'L’invitation n’a pas pu être envoyée : personne n’a été invité. Vérifiez l’adresse et réessayez.',
  'staff.error.notWaiting':
    'Cette invitation n’attend plus de réponse. Rechargez la page.',
  'organization.roles.error.heldInStores':
    'Ce rôle est donné dans certaines boutiques : il ne peut pas couvrir toute l’organisation. Créez un autre rôle pour cela.',
  'invitation.opens.stores':
    'Vous pourrez entrer dans {stores} avec le rôle : {role}.',
  'invitation.opens.organization':
    'Vous pourrez entrer dans toutes les boutiques de cette organisation avec le rôle : {role}.',
  'account.title':
    'Votre compte',
  'account.name.title':
    'Votre nom',
  'account.name.help':
    'Affiché aux lecteurs comme auteur de ce que vous publiez. Votre adresse e-mail n’est jamais affichée.',
  'account.name.save':
    'Enregistrer le nom',
  'account.name.saved':
    'Votre nom a été enregistré.',
  'account.language':
    'Langue',
  'account.language.help':
    'La langue de l’administration, pour vous seulement. Elle s’applique immédiatement.',
  'account.language.saved':
    'Votre langue a été enregistrée.',
  'account.error.firstName':
    'Saisissez votre prénom.',
  'account.error.nameTooLong':
    'Utilisez {max} caractères au maximum.',
  'account.error.nameIsEmail':
    'Les lecteurs voient ce nom : il ne peut pas être une adresse e-mail.',
  'account.error.locale':
    'Choisissez une langue de la liste.',
  'blogPost.author.email':
    'Les lecteurs voient l’auteur : il ne peut pas être une adresse e-mail.',
  'cms.author.addYourName':
    'Ajoutez votre nom',
  'cms.author.addYourName.why':
    'Ajoutez votre nom. En attendant, les lecteurs voient le nom de la boutique comme auteur.',
  'cms.author.unnamed':
    'Collègue sans nom',
  'storeSettings.notifications': 'Notifications',
  'storeSettings.resetInherited': 'Rétablir la valeur héritée',
  'storeSettings.saveFailed': 'Impossible d’enregistrer',
  'notifications.email.title': 'E-mails que vous recevez',
  'notifications.messages': 'Messages de contact',
  'notifications.messages.to':
    'Chaque message de votre formulaire de contact est envoyé par e-mail à {email}.',
  'notifications.messages.owner':
    'Chaque message de votre formulaire de contact est envoyé par e-mail au propriétaire de la boutique, car celle-ci n’a pas d’adresse de contact.',
  'notifications.messages.unread':
    'Chaque message de votre formulaire de contact est envoyé à l’adresse de contact de la boutique.',
  'notifications.messages.help':
    'Si beaucoup arrivent en une heure, un seul e-mail résume les suivants. Vous les retrouvez tous dans Messages.',
  'notifications.messages.change': 'Modifier l’adresse de contact',
  'notifications.developers': 'Pour les développeurs',
  'notifications.developers.help':
    'Transmettez à un autre système ce qui se passe dans cette boutique. Utile seulement si quelqu’un développe une intégration pour vous.',
  'webhooks.event.auth.user.created': 'Compte créé',
  'webhooks.event.auth.tenant.created': 'Boutique créée',
  'webhooks.event.auth.membership.granted': 'Accès accordé à une personne',
  'webhooks.event.auth.membership.revoked': 'Accès retiré à une personne',
  'webhooks.event.auth.partner.created': 'Partenaire créé',
  'webhooks.event.auth.partner-access.requested': 'Accès demandé par un partenaire',
  'webhooks.event.auth.partner-access.granted': 'Accès accordé à un partenaire',
  'webhooks.event.auth.partner-access.revoked': 'Accès retiré à un partenaire',
  'webhooks.event.auth.store.transferred': 'Boutique transférée',
  'webhooks.event.content.page.published': 'Page publiée',
  'webhooks.event.content.page.unpublished': 'Page masquée',
  'webhooks.event.content.page.updated': 'Page modifiée',
  'webhooks.event.content.page.deleted': 'Page supprimée',
  'webhooks.event.content.blog.created': 'Blog créé',
  'webhooks.event.content.blog.updated': 'Blog modifié',
  'webhooks.event.content.blog.deleted': 'Blog supprimé',
  'webhooks.event.content.blog_post.created': 'Article créé',
  'webhooks.event.content.blog_post.updated': 'Article modifié',
  'webhooks.event.content.blog_post.published': 'Article publié',
  'webhooks.event.content.blog_post.unpublished': 'Article masqué',
  'webhooks.event.content.blog_post.deleted': 'Article supprimé',
  'webhooks.event.content.comment.submitted': 'Commentaire écrit',
  'webhooks.event.content.comment.published': 'Commentaire publié',
  'webhooks.event.content.comment.hidden': 'Commentaire masqué',
  'webhooks.event.content.definition.created': 'Type de contenu créé',
  'webhooks.event.storefront.theme.published': 'Thème publié',
  'webhooks.event.storefront.preferences.updated': 'Préférences du site modifiées',
  'webhooks.event.storefront.access.changed': 'Accès au site modifié',
  'webhooks.event.storefront.redirect.created': 'Redirection créée',
  'webhooks.event.files.file.uploaded': 'Fichier importé',
  'webhooks.event.files.file.replaced': 'Fichier remplacé',
  'webhooks.event.files.file.deleted': 'Fichier supprimé',
  'webhooks.event.apps.app.installed': 'Application installée',
  'webhooks.event.apps.app.uninstalled': 'Application désinstallée',
  'webhooks.event.apps.app.suspended': 'Application suspendue',
  'webhooks.event.apps.app.unsuspended': 'Application réactivée',
  'webhooks.event.apps.scopes.updated': 'Autorisations d’une application modifiées',
  'webhooks.title': 'Points de terminaison webhook',
  'webhooks.subtitle.lead': 'Nous envoyons un POST signé lorsqu’un de ces événements se produit. La livraison est au moins une fois, donc le même événement peut arriver deux fois — chaque requête porte un',
  'webhooks.subtitle.tail': 'stable pour que votre côté puisse ignorer ce qu’il a déjà traité.',
  'webhooks.failed.title': 'Impossible de terminer',
  'webhooks.failed': 'La requête a échoué',
  'webhooks.secret.title': 'Copiez cette clé de signature maintenant',
  'webhooks.secret.lead': 'C’est la seule fois où elle sera affichée. Utilisez-la pour vérifier l’en-tête',
  'webhooks.secret.tail': 'sur chaque requête que nous envoyons. Si elle est perdue, supprimez le point de terminaison et enregistrez-le à nouveau.',
  'webhooks.empty': 'Aucun point de terminaison. Rien n’est envoyé nulle part.',
  'webhooks.singular': 'point de terminaison',
  'webhooks.plural': 'points de terminaison',
  'webhooks.column.event': 'Événement',
  'webhooks.column.endpoint': 'Point de terminaison',
  'webhooks.column.status': 'Statut',
  'webhooks.remove': 'Supprimer',
  'webhooks.add.title': 'Ajouter un point de terminaison',
  'webhooks.add.action': 'Ajouter',
  'webhooks.field.event': 'Événement',
  'webhooks.field.event.help': 'Les requêtes l’indiquent par {code}.',
  'webhooks.field.url': 'URL du point de terminaison',
  'webhooks.field.url.placeholder': 'https://example.com/webhooks/deservefirst',
  'webhooks.field.url.help': 'Doit être en https et accessible depuis Internet.',
  'webhooks.error.notAUrl': 'Saisissez une adresse web complète, commençant par https://.',
  'webhooks.error.notHttps': 'Utilisez une adresse commençant par https://.',
  'webhooks.error.deliveryGone': 'Cette livraison n’est plus dans la liste. Rechargez la page.',
  'webhooks.error.gone': 'Ce webhook n’est plus dans la liste. Rechargez la page.',
  'webhooks.error.internalAddress':
    'Cette adresse se trouve sur ce serveur ou sur un réseau privé. Utilisez une adresse accessible depuis Internet.',
  'auth.reset.sent': 'Si un compte existe pour cette adresse, un lien de réinitialisation est en route.',
  'banner.email.why': 'Confirmez {email} pour que nous sachions que ce compte est le vôtre si vous perdez un jour votre mot de passe.',
  'mail.error.disabled': 'L’envoi d’e-mails est désactivé sur cette plateforme : rien n’a été envoyé.',
  'mail.error.tooMany':
    'Plusieurs e-mails ont déjà été envoyés à cette adresse. Vérifiez sa boîte de réception et ses courriers indésirables, ou réessayez dans {minutes} min.',
  'webhooks.deliveries.title': 'Livraisons récentes',
  'webhooks.deliveries.empty': 'Rien n’a encore été envoyé.',
  'webhooks.deliveries.singular': 'livraison',
  'webhooks.deliveries.plural': 'livraisons',
  'webhooks.deliveries.column.attempts': 'Tentatives',
  'webhooks.deliveries.column.response': 'Réponse',
  'webhooks.deliveries.notAttempted': 'Pas encore tentée',
  'webhooks.deliveries.replay': 'Renvoyer',
  'domains.title': 'Connecter un domaine',
  'domains.subtitle':
    'Saisissez un domaine que vous possédez déjà. Vous recevrez un enregistrement DNS à ajouter chez votre registrar, ce qui nous permet de confirmer qu’il est bien le vôtre avant d’y servir quoi que ce soit.',
  'domains.verified': 'Vérifié',
  'domains.waiting': 'En attente du DNS',
  'domains.records.lead':
    'Ajoutez-les chez votre registrar. Le premier prouve que le domaine est le vôtre ; le second dirige les visiteurs vers votre boutique.',
  'domains.record.suffix': 'Enregistrement {label} · {type}',
  'domains.connect': 'Connecter',
  'domains.primary': 'Principal',
  'domains.check': 'Vérifier le DNS',
  'domains.makePrimary': 'Définir comme principal',
  'domains.disconnect': 'Déconnecter',
  'domains.field.domain': 'Domaine',
  'domains.field.domain.placeholder': 'boutique.exemple.com',
  'domains.ownership': 'Propriété',
  'domains.traffic': 'Trafic',
  'domains.record.name': 'Nom',
  'domains.record.value': 'Valeur',
  'locations.title': 'Emplacements',
  'locations.subtitle':
    'Le stock est compté par emplacement, et seuls les emplacements qui traitent les commandes peuvent être choisis au paiement.',
  'locations.failed': 'Cela n’a pas fonctionné',
  'locations.empty':
    'Aucun emplacement pour l’instant. Le stock n’a nulle part où être tant qu’il n’y en a pas.',
  'locations.badge.archived': 'Archivé',
  'locations.badge.fulfils': 'Traite les commandes',
  'locations.badge.stockOnly': 'Stock uniquement',
  'locations.noAddress': 'Aucune adresse',
  'locations.edit': 'Modifier',
  'locations.close': 'Fermer',
  'locations.archive': 'Archiver',
  'locations.restore': 'Restaurer',
  'locations.save': 'Enregistrer',
  'locations.field.name': 'Nom',
  'locations.field.address': 'Adresse',
  'locations.field.country': 'Pays',
  'locations.field.fulfils': 'Traite les commandes',
  'locations.field.fulfils.help':
    'Désactivez ceci pour un emplacement qui détient du stock mais n’expédie jamais.',
  'locations.count.one': '1 emplacement actif.',
  'locations.count.many': '{count} emplacements actifs.',
  'locations.add.title': 'Ajouter un emplacement',
  'locations.add.action': 'Ajouter l’emplacement',
  'locations.add.cancel': 'Annuler',
  'locations.readOnly':
    'Votre accès permet de voir les emplacements mais pas de les modifier.',
  'commerce.shipping.title': 'Frais de livraison',
  'commerce.shipping.subtitle':
    'Ce qui est proposé au client au paiement. Un tarif désactivé n’est pas proposé.',
  'commerce.shipping.unreadable.title': 'Impossible de charger les tarifs',
  'commerce.shipping.unreadable.body':
    'La livraison est peut-être désactivée pour cette boutique, ou l’API n’a pas répondu. Ce n’est pas la même chose que ne pas avoir de tarifs — rien n’a été modifié.',
  'commerce.shipping.none.title': 'Aucun tarif configuré',
  'commerce.shipping.none.body':
    'Le paiement ne peut pas proposer de livraison, donc personne ne peut finaliser une commande. Les tarifs s’ajoutent via l’API tant que cet écran ne permet pas de les créer.',
  'commerce.shipping.offer': 'Proposer {name} au paiement',
  'commerce.shipping.failed': 'Impossible de modifier ce tarif',
  'commerce.payments.title': 'Moyens de paiement',
  'commerce.payments.subtitle':
    'Comment le client paie. Ce sont ceux que cette boutique encaisse elle-même — un prestataire installé par une application se gère depuis cette application.',
  'commerce.payments.unreadable.title': 'Impossible de charger les moyens de paiement',
  'commerce.payments.unreadable.body':
    'Les paiements sont peut-être désactivés pour cette boutique, ou l’API n’a pas répondu. Ce n’est pas la même chose que ne pas en avoir — rien n’a été modifié.',
  'commerce.payments.none.title': 'Aucun moyen de paiement',
  'commerce.payments.none.body':
    'Le paiement n’a rien à proposer, donc personne ne peut finaliser une commande.',
  'commerce.payments.needsApproval': 'Approbation requise',
  'commerce.payments.offer': 'Proposer {name} au paiement',
  'commerce.payments.failed': 'Impossible de modifier ce moyen de paiement',
  'giftCards.title': 'Cartes-cadeaux',
  'giftCards.subtitle': 'Des soldes que votre boutique a déjà encaissés',
  'giftCards.failed': 'Cela n’a pas fonctionné',
  'giftCards.how.title': 'Comment cela fonctionne aujourd’hui',
  'giftCards.how.body':
    'Vous pouvez émettre des cartes et suivre leurs soldes ici, et le code d’une carte s’affiche une seule fois à sa création. Un client peut dépenser une carte au paiement : elle règle ce qu’elle peut sur la commande et le solde affiché ici diminue d’autant. La commande conserve son total complet, car une carte-cadeau est un moyen de paiement et non une remise. Rien sur cette page n’est une estimation.',
  'giftCards.how.notYet':
    'Il n’existe pas encore d’historique d’utilisation ni de total des soldes en circulation. Chaque carte indique ce qu’il reste sur son montant d’émission.',
  'giftCards.list.title': 'Cartes',
  'giftCards.list.empty': 'Aucune carte-cadeau pour l’instant.',
  'giftCards.status.active': 'Active',
  'giftCards.status.disabled': 'Désactivée',
  'giftCards.status.used': 'Épuisée',
  'giftCards.balanceOf': 'Il reste {balance} sur {initial}',
  'giftCards.expiresOn': 'Expire le {date}',
  'giftCards.issued.title': 'Carte créée — copiez le code maintenant',
  'giftCards.issued.once':
    'C’est la seule fois où ce code peut être affiché. Il est stocké sous forme hachée : personne — pas même cette plateforme — ne peut le retrouver. S’il est perdu, émettez une autre carte.',
  'giftCards.issue.title': 'Émettre une carte',
  'giftCards.issue.action': 'Émettre la carte',
  'giftCards.issue.note':
    'Le code est généré ici plutôt que choisi, car une carte est dépensable par quiconque la détient.',
  'giftCards.field.amount': 'Montant ({currency})',
  'giftCards.field.amount.help': 'La valeur de la carte. La boutique a déjà reçu cette somme.',
  'giftCards.field.expiresAt': 'Expire le',
  'giftCards.field.optional': 'Facultatif',
  'giftCards.field.note': 'Note',
  'giftCards.field.note.help': 'Pour vos archives — pour qui elle était, ou quelle commande l’a payée.',
  'giftCards.field.balance': 'Solde',
  'giftCards.balance.save': 'Enregistrer le solde',
  'giftCards.disable': 'Désactiver',
  'giftCards.enable': 'Activer',
  'giftCards.column.code': 'Code',
  'giftCards.column.balance': 'Solde',
  'giftCards.column.status': 'Statut',
  'giftCards.column.expires': 'Expire le',

  // Paramètres — général et politiques
  'settings.general.saveFailed': 'Cela n’a pas été enregistré',
  'settings.general.addressSaveFailed': 'Cette adresse n’a pas été enregistrée.',
  'settings.general.details': 'Détails de la boutique',
  'settings.general.name': 'Nom de la boutique',
  'settings.general.name.help':
    'Affiché au personnel dans l’administration et aux clients partout où la boutique est nommée.',
  'settings.general.email': 'E-mail de contact de la boutique',
  'settings.general.email.help':
    'Là où les clients vous joignent. Laissez vide si vous préférez ne pas en publier.',
  'settings.general.phone': 'Téléphone de la boutique',
  'settings.general.defaults': 'Valeurs par défaut',
  'settings.general.timezone': 'Fuseau horaire',
  'settings.general.timezone.help': 'L’horloge utilisée pour toutes les dates de votre boutique, par exemple la mise en ligne d’un article.',
  'settings.general.timezone.search': 'Rechercher un fuseau horaire',
  'settings.general.timezone.search.example': 'Paris, Tokyo, Pacifique…',
  'settings.general.timezone.search.none': 'Aucun fuseau horaire ne correspond à « {search} ».',
  'settings.general.timezone.search.more': '{shown} résultats affichés sur {total}. Précisez votre recherche.',
  'settings.general.language': 'Langue par défaut',
  'settings.general.currency': 'Devise de la boutique',
  'settings.general.currency.help':
    'Les prix sont stockés dans cette devise. La changer ne convertit pas les prix existants.',
  'settings.general.address': 'Adresse de la boutique',
  'settings.general.address.help':
    'Utilisée sur les factures et les reçus, et par les règles de taxe et de livraison qui demandent d’où vous opérez.',
  'settings.general.address.line1': 'Adresse',
  'settings.general.address.line2': 'Appartement, bureau, etc.',
  'settings.general.address.city': 'Ville',
  'settings.general.address.region': 'État ou région',
  'settings.general.address.postalCode': 'Code postal',
  'settings.general.address.country': 'Pays',
  'settings.general.address.country.help':
    'Nécessaire dès qu’une autre partie de l’adresse est remplie.',
  'settings.general.notSet': 'Non défini',
  'settings.general.save': 'Enregistrer',

  'settings.policies.title': 'Politiques de la boutique',
  'settings.policies.help':
    'Votre thème peut y renvoyer, par exemple depuis le pied de page. Une politique que vous n’avez pas rédigée est omise plutôt que liée à une page vide.',
  'settings.policies.saveFailed': 'Cela n’a pas été enregistré',
  'settings.policies.published': 'Sur votre boutique en ligne',
  'settings.policies.unwritten': 'Non rédigée',
  'settings.policies.close': 'Fermer',
  'settings.policies.edit': 'Modifier',
  'settings.policies.write': 'Rédiger',
  'settings.policies.read': 'Lire',
  'settings.policies.bodyLabel': 'Texte : {policy}',
  'settings.policies.body.help':
    'Vider ce champ retire la politique de votre site.',
  'settings.policies.save': 'Enregistrer',

  'organization.noEntity': 'Aucune entité',

  // Partenaire — Versements
  'payouts.title': 'Versements',
  'payouts.subtitle': 'Revenus des recommandations, et comment ils sont versés',
  'payouts.empty.title': 'Aucun versement',
  'payouts.empty.body':
    'Les versements apparaîtront ici lorsque des revenus de recommandation seront enregistrés. Cette organisation n’a rien gagné, il n’y a donc rien dû.',
  'payouts.method.title': 'Mode de versement',
  'payouts.method.body':
    'Non configuré. Cette installation n’a pas de prestataire de règlement : il n’y a donc aucun compte où l’argent pourrait arriver, ni calendrier à vous montrer.',
  'payouts.method.who':
    'En ajouter un relève d’un administrateur, et non de cette page — c’est pourquoi elle ne le propose pas.',

  // Partenaire — Équipe
  'team.title': 'Équipe',
  'team.failed': 'Impossible de réaliser cette action',
  'team.column.person': 'Personne',
  'team.column.role': 'Rôle',
  'team.column.reach': 'Peut accéder à',
  'team.invited': 'Invitée',
  'team.role.owner': 'Propriétaire',
  'team.role.admin': 'Administrateur',
  'team.role.member': 'Membre',
  'team.role.owner.means': 'Tout, y compris qui travaille ici',
  'team.role.admin.means': 'Le travail client, et les demandes d’accès aux marchands',
  'team.role.member.means': 'Lecture seule dans chaque boutique cliente',
  'team.owner.transfer': 'Transférez la propriété pour changer',
  'team.remove': 'Retirer',
  'team.add.title': 'Ajouter quelqu’un',
  'team.field.role': 'Rôle',
  'team.add.help': 'L’ajout de personnes à un compte partenaire n’est pas encore disponible.',

  /**
   * Les 130 clés qui n’existaient qu’en anglais (**B82-00X**).
   *
   * Une marchande francophone atteignant l’une d’elles lisait de l’anglais sans
   * qu’aucune trace ne soit écrite — le repli est silencieux par conception
   * (**B71-002**). Traduites par écran plutôt qu’en vrac, parce qu’un vidage
   * massif ne peut pas s’accorder : chaque phrase s’accorde avec SON nom, et
   * c’est la leçon de **B77-002**. Les échantillons de données d’une boutique
   * restent en anglais (**B67-003**), et aucun `{param}` ne transporte de
   * l’anglais écrit par la plateforme (**B58-005**).
   */

  // Clients — colonnes, vues, filtres et valeurs de filtre
  'customers.column.consent': 'Abonnement aux e-mails',
  'customers.column.orders': 'Commandes',
  'customers.column.spent': 'Montant dépensé',
  'customers.views.subscribed': 'Abonnés aux e-mails',
  'customers.views.active': 'Avec un compte',
  'customers.filters.status': 'Statut du compte',
  'customers.filters.consent': 'Abonnement aux e-mails',
  /**
   * Valeurs du filtre « Statut du compte » : elles s’accordent avec *le compte*,
   * le nom que porte leur propre colonne, et non avec la personne.
   *
   * **B82-032.** « Invité » était la seule des quatre à ne pas y parvenir, et
   * pour deux raisons. D’abord le genre : le participe s’accorde avec la
   * personne invitée, ce que le standard du projet refuse (voir
   * `members.status.*` et `organization.users.removed.body`). Ensuite le sens :
   * « compte invité » se lit en français comme un compte d’invité, c’est-à-dire
   * l’inverse de ce qui est décrit. « Invitation envoyée » nomme l’invitation,
   * s’accorde avec elle, et dit exactement ce qui s’est passé — le même mot que
   * `members.status.pending`, pour le même motif.
   */
  'customers.status.active': 'Actif',
  'customers.status.invited': 'Invitation envoyée',
  'customers.status.declined': 'Refusé',
  'customers.status.disabled': 'Désactivé',
  'customers.consent.subscribed': 'Abonné',
  // `notSubscribed`, et non `no` : la valeur transmise est `not-subscribed`, et
  // le filtre et la cellule résolvent désormais la MÊME clé (**B82-019**).
  'customers.consent.notSubscribed': 'Non abonné',
  'customers.consent.pending': 'En attente',
  'customers.consent.unknown': 'Inconnu',

  // Le générateur de segments (**B82-038**). « Abonnement aux e-mails » et
  // « Statut du compte » viennent de `customers.filters.*`, qui les tient déjà
  // pour les filtres de la liste de la clientèle.
  'segment.field.name': 'Nom',
  'segment.field.countryCode': 'Pays',
  'segment.field.ordersCount': 'Nombre de commandes',
  'segment.field.totalSpent': 'Total dépensé',
  'segment.field.tag': 'Étiquette',
  // Invariables, comme les opérateurs du générateur de collections : le champ
  // de la ligne est masculin ou féminin selon la ligne (**B77-002**).
  'segment.operator.equals': 'est',
  'segment.operator.notEquals': 'n’est pas',
  'segment.operator.greaterThan': 'plus de',
  'segment.operator.lessThan': 'moins de',
  'segment.match.label': 'La clientèle doit correspondre à',
  'segment.match.all': 'toutes ces conditions',
  'segment.match.any': 'au moins une de ces conditions',
  'segment.conditions': 'Conditions',
  'segment.condition.add': 'Ajouter une condition',
  'segment.condition.field': 'Champ',
  'segment.condition.operator': 'Est',
  'segment.condition.value': 'Valeur',
  'segment.condition.remove': 'Retirer',
  'segment.counting': 'calcul en cours…',
  // Le marqueur du plafond passe DEVANT le nombre en français, là où un suffixe
  // ne peut pas aller : deux clés plutôt qu’un « + » collé au chiffre.
  'segment.count': '{count} clients',
  'segment.count.capped': 'au moins {count} clients',
  'segment.members.title': 'Qui correspond en ce moment',
  'segment.members.note':
    'Calculé à l’ouverture de cette page. Un segment conserve la question, pas la réponse : le résultat change en même temps que la clientèle.',
  'segment.members.none': 'Personne ne correspond à ces conditions aujourd’hui.',

  // Produits — archivage
  'products.archive.pending': 'Archivage…',
  'products.archive.body.one':
    'Un produit archivé est masqué sur votre boutique en ligne. Il reste dans la vue Archivés, et son statut peut être rétabli.',
  'products.archive.body.many':
    'Les produits archivés sont masqués sur votre boutique en ligne. Ils restent dans la vue Archivés, et leur statut peut être rétabli.',
  'products.archive.failed': 'Impossible d’archiver.',
  /**
   * « Archivés : {done} sur {total} » plutôt que « Archivé {done} sur {total} » :
   * la forme avec deux-points n’a pas à s’accorder avec un nombre qui peut
   * valoir 1 (**B77-002**).
   */
  'products.archive.partial': 'Archivés : {done} sur {total}. {detail}',
  'products.archive.rest': 'Les autres n’ont pas été archivés.',

  // Pages — liste
  'pages.column.url': 'URL',
  'pages.column.published': 'Publiée le',
  /**
   * « Toutes » pour des pages, « Tous » pour des clients : la même vue « All »
   * ne peut pas avoir une seule traduction (**B77-002**).
   */
  'pages.views.all': 'Toutes',
  'pages.filters.status': 'Visibilité',
  'pages.status.published': 'Publiée',
  'pages.status.draft': 'Brouillon',

  // Articles de blog — un article est masculin, une page est féminine
  'articles.singular': 'article',
  'articles.filters.status': 'Visibilité',
  'articles.status.published': 'Publié',
  'articles.status.draft': 'Brouillon',

  // Messages de contact
  'messages.singular': 'message',
  'messages.column.body': 'Message',
  'messages.column.status': 'Statut',
  'messages.column.received': 'Reçu le',
  'messages.filters.status': 'Statut',
  'messages.status.read': 'Lu',
  'messages.status.replied': 'Répondu',
  'messages.status.spam': 'Indésirable',
  // Messages de contact : la ligne du menu, un message, et ce qu’on peut en faire
  'nav.store.messages': 'Messages',
  'nav.unread': 'Non lus : {count}',
  'messages.detail.title': 'Message de {name}',
  'messages.detail.page': 'Envoyé depuis la page {page}',
  'messages.action.reply': 'Répondre par e-mail',
  'messages.action.read': 'Marquer comme lu',
  'messages.action.unread': 'Marquer comme non lu',
  'messages.action.delete': 'Supprimer',
  'messages.reply.subject': 'Re : votre message',
  'messages.delete.title': 'Supprimer ce message ?',
  'messages.delete.body':
    'Cette action est irréversible. Le message et les coordonnées de son auteur sont effacés ici. Un e-mail déjà reçu reste dans votre boîte.',
  'messages.delete.cancel': 'Annuler',
  'messages.failed': 'Cette modification n’a pas pu être enregistrée. Réessayez.',
  'messages.gone': 'Ce message a déjà été supprimé.',
  // Adresses laissées dans le formulaire d’inscription d’un thème
  'subscribers.title': 'Abonnés',
  'subscribers.singular': 'abonné',
  'subscribers.plural': 'abonnés',
  'subscribers.badge': 'Abonné',
  'subscribers.column.address': 'Adresse',
  'subscribers.column.since': 'Inscription',
  'subscribers.column.page': 'Page',
  'subscribers.export': 'Exporter en CSV',
  'subscribers.export.failed': 'Le fichier n’a pas pu être créé. Réessayez.',
  'subscribers.exported': 'Dernier export : {when}',
  'subscribers.exportedBy': 'Dernier export : {when}, par {who}',
  'subscribers.action.delete': 'Retirer l’abonné',
  'subscribers.delete.title': 'Retirer cet abonné ?',
  'subscribers.delete.body':
    'Cette action est irréversible. L’adresse est effacée de vos abonnés. Les messages que cette personne vous a envoyés sont conservés à part jusqu’à ce que vous les supprimiez, comme les fichiers déjà exportés.',

  // Commandes — l’absence de valeur dans une cellule
  'orders.column.empty': '—',

  // Page — l’éditeur
  'page.untitled': 'Page sans titre',
  'page.viewOnStore': 'Voir sur votre boutique',
  'page.reload': 'Recharger',
  'page.field.content.help':
    'Une page publiée ne peut pas être vide. La mise en forme est enregistrée en HTML.',
  'page.field.handle.help':
    'Les anciens liens continuent de fonctionner : renommer ajoute une redirection, listée sous Boutique en ligne → Redirections d’URL.',
  'page.images.insert': 'Insérer une image',
  'page.images.close': 'Fermer le sélecteur d’images',
  'page.images.empty':
    'Téléversez une image dans Contenu → Fichiers pour pouvoir en insérer une ici.',
  'page.error.save': 'Impossible d’enregistrer',
  'page.error.duplicate': 'Impossible de dupliquer cette page',
  'page.error.conflict': 'Quelqu’un d’autre a modifié cette page',
  /**
   * `{removed}` transporte des noms de balises et d’attributs — `script`,
   * `onerror`, `a[href]` — que la plateforme n’a pas écrits comme de la prose
   * et qui ne se traduisent pas.
   */
  'page.sanitised.body':
    'Enregistré, sans {removed}. Le corps d’une page est rendu tel quel sur votre boutique en ligne : les scripts, les intégrations et les gestionnaires d’événements ne peuvent donc pas être enregistrés.',
  'page.visibility.firstPublished': 'Première publication le {date}',
  'page.schedule.set': 'Mise en ligne le {date}. Les heures sont celles de votre navigateur.',
  'page.schedule.empty':
    'Laissez vide pour publier manuellement. Les heures sont celles de votre navigateur.',
  'page.template.note':
    'Chaque page utilise le modèle par défaut du thème. En choisir un autre ne fait pas partie de cette installation.',

  // Page — versions et historique
  'page.versions.empty':
    'Aucune version enregistrée pour le moment. Chaque enregistrement conservera désormais une copie du titre et du contenu, à laquelle vous pourrez revenir.',
  'page.versions.version': 'Version {number}',
  'page.versions.current': 'Actuelle',
  'page.versions.restoredFrom': 'Restaurée depuis la version {version}',
  'page.versions.hide': 'Masquer',
  'page.versions.empty.body': '(vide)',
  'page.history.empty':
    'Rien d’enregistré pour le moment. Les modifications faites à partir de maintenant figureront ici.',
  'page.history.note':
    'Un relevé de ce qui a changé, et quand. Le texte lui-même vit dans Versions ci-dessus — les modifications faites avant que les versions soient conservées ont une ligne ici et rien vers quoi revenir.',

  // Éditeur de texte enrichi

  /**
   * Fiche de recherche — le panneau est partagé par les pages, les collections
   * et les articles de blog, donc « Masqué » ne peut s’accorder avec aucun des
   * trois : `page.seo.hidden` est une locution sans participe accordé.
   */
  'page.seo.title': 'Fiche de recherche',
  'page.seo.description':
    'Comment cette page apparaît dans les résultats de recherche. Laissez un champ vide et le titre et le contenu de la page sont utilisés.',
  'page.seo.pageTitle': 'Titre de la page',
  'page.seo.metaDescription': 'Méta-description',
  'page.seo.canonical': 'URL canonique',
  'page.seo.canonical.help':
    'Facultatif. Indiquez l’original aux moteurs de recherche lorsque cette page en duplique une.',
  'page.seo.noIndex': 'Masquer des moteurs de recherche',
  'page.seo.noIndex.help':
    'Ajoute noindex. La page reste accessible à toute personne qui en connaît l’adresse.',
  'page.seo.noFollow': 'Ne pas suivre les liens de cette page',
  'page.seo.hidden': 'Hors des résultats de recherche',
  'page.seo.save': 'Enregistrer la fiche de recherche',

  // Organisation — nom et accès en lecture seule
  'organization.name.help': 'Ce que le personnel voit au-dessus de chaque boutique de cette organisation.',
  'organization.readOnly': 'Votre accès permet de consulter ceci mais pas de le modifier.',
  'organization.counts.stores.one': '1 boutique',
  'organization.rename.failed': 'Impossible de renommer cette organisation.',
  'organization.failed': 'Cela n’a pas fonctionné.',

  // Organisation — entités juridiques
  'organization.entities.description':
    'Les entreprises juridiques sous lesquelles cette organisation opère. Une boutique appartient à l’une d’elles, ce qui détermine qui facture un client et où la taxe est due.',
  'organization.entities.empty':
    'Aucune entité enregistrée. Les boutiques d’ici ne sont pas encore rattachées à une entreprise juridique.',
  'organization.entities.failed': 'Impossible d’ajouter cette entreprise.',
  'organization.entities.save': 'Ajouter l’entreprise',
  'organization.entities.cancel': 'Annuler',
  'organization.entities.type': 'Type d’entreprise',
  /**
   * Les formes juridiques citées en exemple restent telles quelles : ce sont des
   * valeurs qu’une entreprise porte, pas de la prose (**B67-003**).
   */
  'organization.entities.type.help': 'Facultatif — Corporation, GmbH, Private company.',
  'organization.entities.tax': 'Immatriculation fiscale',
  'organization.entities.tax.help':
    'Facultatif. Une entreprise qui ne s’est pas encore immatriculée est un état valide.',
  'organization.entities.taxOnFile': 'Numéro fiscal enregistré',
  'organization.entities.invoiceHelp': 'Ce qui apparaît sur les factures.',
  /** Une entité est féminine, un produit est masculin — d’où « Archivée » ici. */
  'organization.entities.archived': 'Archivée',
  'organization.entities.archive': 'Archiver',
  'organization.entities.restore': 'Restaurer',
  'organization.entities.none': 'Aucune entité',

  // Organisation — les personnes qui y ont un accès
  'organization.users.hidden': 'Votre accès ne permet pas de voir qui d’autre y a accès.',
  'organization.users.noRole': 'Aucun rôle',
  /**
   * Le sujet est une personne : la phrase ne porte donc aucun participe accordé
   * (« n’a plus accès » et non « a été retiré·e »).
   */
  'organization.users.removed.body':
    '{name} n’a plus accès, et toute session ouverte a été fermée.',

  // Organisation — invitations
  'organization.invitations.description':
    'Une invitation envoie un lien par e-mail. Personne n’obtient d’accès avant de l’avoir suivi — jusque-là, l’invitation figure ici et peut être retirée.',
  'organization.invitations.empty': 'Aucune invitation en attente.',
  'organization.invitations.role': 'Peut agir en tant que',
  'organization.invitations.sent.body':
    'Un e-mail est en route vers {email}. Cette personne rejoindra vos collègues dès qu’elle aura accepté. Si l’adresse le refuse, la liste ci-dessous l’indique et vous pourrez la corriger.',
  'organization.invitations.cannot': 'Votre accès ne permet pas d’inviter des personnes.',
  /**
   * Ces deux badges s’affichent à côté du NOM d’une personne. « Invité » aurait
   * choisi un genre pour elle, donc la phrase s’accorde avec l’invitation.
   */
  'organization.invitations.invited': 'Invitation envoyée',
  'organization.invitations.withdrawn': 'Invitation retirée',
  'organization.invitations.undelivered': 'Non remise',
  'organization.invitations.undelivered.body':
    'L’e-mail envoyé à {email} a été refusé : personne n’a été invité. Vérifiez l’adresse et renvoyez-le.',
  'organization.invitations.correct': 'Corriger et renvoyer',
  'organization.invitations.withdraw': 'Retirer',
  'organization.invitations.invitedBy': 'invitation envoyée par {name}',

  // Organisation — ce qui n’existe pas encore
  'organization.missing.body':
    'La politique de sécurité de l’organisation — durée des sessions, exigences de double authentification, règles d’adresses IP — ne fait pas partie de cette installation.',

  // Organisation — rôles
  'organization.roles.description':
    'Ce qu’un collègue peut faire. Les rôles intégrés ne peuvent pas être modifiés ; créez le vôtre pour quelque chose de plus restreint.',
  /** `{permissions}` et `{people}` sont des nombres, jamais des mots. */
  'organization.roles.summary': '{permissions} permissions · {people} titulaires',
  'organization.roles.name': 'Nom du rôle',
  'organization.roles.choose': 'Choisissez ce que ce rôle permet de faire.',
  'organization.roles.notYours': 'vous ne l’avez pas vous-même',
  'organization.roles.edit': 'Modifier',
  'organization.roles.cancelEdit': 'Annuler',
  'organization.roles.save': 'Enregistrer le rôle',
  'organization.roles.editing':
    'Modification d’un rôle existant. L’enregistrement remplace ce qu’il permet de faire.',
  'organization.roles.failed': 'Impossible d’enregistrer ce rôle.',

  /**
   * Statuts et genres lus directement sur un DTO (**B82-019**).
   *
   * Chaque mot s’accorde avec SON PROPRE nom, jamais avec une formule
   * (**B77-002**) — et le nom change d’une famille à l’autre :
   *
   *   catalogue, bon de commande, transfert, frais, point de terminaison  → masculin
   *   entreprise, application, boutique, collection, entrée, livraison,
   *   fonction, décision                                                 → féminin
   *
   * C’est exactement pourquoi il n’y a pas de `statut.actif` partagé ici : le
   * même mot anglais `Active` s’écrit « Actif » pour un point de terminaison et
   * « Active » pour une boutique, et une clé commune serait fausse une fois sur
   * deux.
   *
   * Les clés sont en camelCase là où la valeur transmise porte un tiret ou un
   * souligné (`on-hold` → `onHold`) : `KEY_SHAPED` n’accepte ni l’un ni
   * l’autre.
   */
  // « catalogue » — masculin.
  'catalogs.status.draft': 'Brouillon',
  'catalogs.status.published': 'Publié',
  'catalogs.status.archived': 'Archivé',

  // « entreprise » — féminin (voir `companies.add`).
  'companies.status.active': 'Active',
  'companies.status.onHold': 'En attente',
  'companies.status.closed': 'Fermée',

  // « entrée » — féminin (voir `metaobject.entriesUsing.one`).
  'metaobject.status.draft': 'Brouillon',
  'metaobject.status.published': 'Publiée',

  // « collection » — féminin.
  'collections.type.manual': 'Manuelle',
  'collections.type.automated': 'Automatisée',

  /**
   * Le tri des produits — un SECOND énuméré sur la même liste (**B82-019**).
   *
   * `sortOrder` et `type` partagent la valeur `manual` : une fois la colonne
   * « Type » traduite, la colonne de tri voisine affichait encore `manual`, sur
   * la même ligne. Deux vocabulaires, deux familles de clés — et ici « Manuel »
   * se rapporte au tri, pas à la collection, donc le mot n’est pas le même
   * qu’au-dessus.
   */
  'collections.sortOrder.manual': 'Manuel',
  'collections.sortOrder.bestSelling': 'Meilleures ventes',
  'collections.sortOrder.titleAsc': 'Titre de A à Z',
  'collections.sortOrder.titleDesc': 'Titre de Z à A',
  'collections.sortOrder.priceAsc': 'Prix croissant',
  'collections.sortOrder.priceDesc': 'Prix décroissant',
  'collections.sortOrder.createdDesc': 'Les plus récents',

  // « point de terminaison » — masculin ; « livraison » — féminin. Deux noms
  // sur le même écran, et c’est pour cela que ce sont deux familles de clés.
  'webhooks.status.active': 'Actif',
  'webhooks.status.paused': 'En pause',
  'webhooks.status.disabled': 'Désactivé',
  'webhooks.deliveries.status.pending': 'En attente',
  'webhooks.deliveries.status.delivered': 'Livrée',
  'webhooks.deliveries.status.failed': 'Échouée',
  'webhooks.deliveries.status.dead': 'Abandonnée',

  // « frais » — masculin (voir `page.activeCharges` : « Frais actifs »).
  'charges.status.pending': 'En attente',
  'charges.status.active': 'Actif',
  'charges.status.declined': 'Refusé',
  'charges.status.cancelled': 'Annulé',
  'charges.status.expired': 'Expiré',

  // « application » — féminin (voir `page.installedApps`).
  'apps.status.draft': 'Brouillon',
  'apps.status.published': 'Publiée',
  'apps.status.suspended': 'Suspendue',

  // « fonction » — féminin (voir `banner.apps.notDeployed`).
  'functions.status.active': 'Active',
  'functions.status.disabled': 'Désactivée',

  // « décision » — féminin.
  'scopeReview.decision.approved': 'Approuvée',
  'scopeReview.decision.denied': 'Refusée',
  'scopeReview.decision.waiting': 'En attente',

  // « bon de commande » et « transfert » sont tous deux masculins, donc un seul
  // jeu de mots convient aux deux moitiés de cet écran.
  'receiving.status.draft': 'Brouillon',
  'receiving.status.ordered': 'Commandé',
  'receiving.status.partial': 'Partiellement reçu',
  'receiving.status.received': 'Reçu',
  'receiving.status.cancelled': 'Annulé',
  'receiving.status.inTransit': 'En transit',

  // « boutique » — féminin.
  'stores.type.live': 'En ligne',
  'stores.type.development': 'Développement',
  'stores.type.clientTransfer': 'Transfert au client',
  'stores.type.passwordProtected': 'Protégée par mot de passe',
  'stores.status.active': 'Active',
  'stores.status.paused': 'En pause',
  'stores.status.closed': 'Fermée',

  /**
   * Un siège, nommé par l’ACCÈS et non par la personne qui l’occupe.
   *
   * `team.invited` dit « Invitée », ce qui attribue un genre à la personne
   * invitée. Le sujet est ici une personne : ces mots disent donc ce qui est
   * vrai de son accès — envoyé, actif, retiré — et ne s’accordent avec rien
   * qui la concerne.
   */
  'members.status.active': 'Accès actif',
  'members.status.pending': 'Invitation envoyée',
  'members.status.revoked': 'Accès retiré',

  // Une colonne booléenne : `EntityList` écrivait « Yes » / « No » dans toutes
  // les langues.
  'common.yes': 'Oui',
  'common.no': 'Non',

  /**
   * Les mots qu’une ROUTE de liste déclare (**B82-029**).
   *
   * En-têtes de colonnes, options de facettes et noms des vues enregistrées.
   * Chaque jeu s’accorde avec SON PROPRE nom (**B77-002**) : « Toutes » pour
   * les demandes, les collections et les entreprises, « Tous » pour les bons de
   * commande, les transferts, les segments et les menus. Une seule clé
   * partagée serait fausse une fois sur deux.
   */
  'requests.singular': 'demande',
  'requests.plural': 'demandes',
  'requests.column.reference': 'Demande',
  'requests.column.status': 'Statut',
  'requests.column.items': 'Articles',
  'requests.column.subtotal': 'Sous-total',
  'requests.filters.status': 'Statut',
  'requests.views.all': 'Toutes',
  'requests.views.toQuote': 'À chiffrer',
  'requests.views.awaitingReply': 'En attente de réponse',

  /**
   * Les statuts d’une demande tels qu’une PASTILLE les affiche (**B82-032**).
   *
   * `request.status.*` reste en minuscules : ces mots sont insérés dans « Une
   * demande {status} ne peut pas être modifiée. » Ici les mêmes mots portent
   * une majuscule, comme toutes les autres pastilles de l’administration, et
   * s’accordent avec « demande », qui est féminin.
   */
  'requests.status.draft': 'Brouillon',
  'requests.status.submitted': 'Soumise',
  'requests.status.quoted': 'Chiffrée',
  'requests.status.accepted': 'Acceptée',
  'requests.status.declined': 'Refusée',
  'requests.status.expired': 'Expirée',
  'requests.status.cancelled': 'Annulée',

  // « bon de commande » — masculin.
  'purchaseOrders.singular': 'bon de commande',
  'purchaseOrders.plural': 'bons de commande',
  'purchaseOrders.column.reference': 'Bon de commande',
  'purchaseOrders.column.supplier': 'Fournisseur',
  'purchaseOrders.column.status': 'Statut',
  'purchaseOrders.column.expected': 'Attendu le',
  'purchaseOrders.column.destination': 'Destination',
  'purchaseOrders.column.items': 'Articles',
  'purchaseOrders.filters.status': 'Statut',
  'purchaseOrders.views.all': 'Tous',
  'purchaseOrders.views.open': 'Ouverts',
  // Nomme son propre nom — « date » — plutôt que de s’accorder avec le libellé
  // de la colonne, qui ne dit pas de quoi il parle.
  'purchaseOrders.expectedNotSet': 'Aucune date',

  // « transfert » — masculin.
  'transfers.singular': 'transfert',
  'transfers.plural': 'transferts',
  'transfers.column.reference': 'Transfert',
  'transfers.column.status': 'Statut',
  'transfers.column.items': 'Articles',
  'transfers.column.origin': 'De',
  'transfers.column.destination': 'À',
  'transfers.filters.status': 'Statut',
  'transfers.views.all': 'Tous',

  // « collection » — féminin.
  'collections.singular': 'collection',
  'collections.plural': 'collections',
  'collections.column.title': 'Titre',
  'collections.column.type': 'Type',
  'collections.column.sortOrder': 'Tri des produits',
  'collections.filters.type': 'Type de collection',
  'collections.views.all': 'Toutes',

  // « entreprise » — féminin.
  'companies.singular': 'entreprise',
  'companies.plural': 'entreprises',
  'companies.column.name': 'Entreprise',
  'companies.column.status': 'Statut',
  'companies.column.locations': 'Établissements',
  'companies.column.contacts': 'Contacts',
  'companies.filters.status': 'Statut du compte',
  'companies.views.all': 'Toutes',

  // « segment » — masculin. « Toutes les conditions » s’accorde avec
  // « conditions », qui est écrit dans la phrase : ce n’est pas une formule.
  'segments.singular': 'segment',
  'segments.plural': 'segments',
  'segments.column.name': 'Segment',
  'segments.column.match': 'Correspondances',
  'segments.filters.match': 'Correspondance des conditions',
  'segments.match.all': 'Toutes les conditions',
  'segments.match.any': 'N’importe quelle condition',
  'segments.views.all': 'Tous',

  // « article » — masculin.
  'articles.column.title': 'Titre',
  'articles.column.published': 'Publié le',
  'articles.views.all': 'Tous',
  'articles.views.draft': 'Brouillons',

  // « type de contenu » — masculin.
  'metaobjects.singular': 'type de contenu',
  'metaobjects.plural': 'types de contenu',
  'metaobjects.column.name': 'Nom',
  'metaobjects.column.type': 'Type',
  'metaobjects.column.description': 'Description',
  'metaobjects.views.all': 'Tous',
  'metaobjects.notShown': 'Les entrées créées ici sont enregistrées, mais vos articles, vos pages et votre thème ne peuvent pas encore les afficher.',

  // « menu » — masculin.
  'menus.singular': 'menu',
  'menus.plural': 'menus',
  'menus.column.title': 'Titre',
  'menus.column.handle': 'Identifiant d’URL',
  'menus.views.all': 'Tous',

  // « message » — masculin.
  'messages.views.all': 'Tous',

  // Les deux tableaux de bord qui ne sont pas l’accueil (**B82-028**). Leur
  // sous-titre passait par `storeName`, le nom de la boutique.
  'page.analytics.sub': 'Ce qui s’est passé',
  'page.growth.sub': 'Ce qui demande votre attention',

  // La note sous chaque carte de connexion (**B82-028**).
  'auth.needHelp.store':
    'Besoin d’aide ? Communiquez avec la personne propriétaire ou responsable de la boutique.',
  /**
   * Aucun participe ne s’accorde avec la personne qui lit (**B77-002**, et la
   * même règle que `organization.users.removed.body` plus haut) : « la personne
   * à l’origine de votre invitation » plutôt que « qui vous a invité·e », et
   * « votre session est déjà ouverte » plutôt que « vous êtes déjà connecté·e ».
   */
  'auth.needHelp.inviter':
    'Besoin d’aide ? Communiquez avec la personne à l’origine de votre invitation.',
  'auth.signedIn': 'Votre session est déjà ouverte.',
  'auth.logOut': 'Se déconnecter',
  'partnerStart.create': 'Créer et configurer une nouvelle organisation partenaire',
  'partnerStart.join': 'Rejoindre une organisation partenaire existante',
  'partnerStart.join.help':
    'On rejoint une organisation sur invitation : demandez-en une à une personne qui l’administre.',
  // Les deux pages SERVEUR vers lesquelles un e-mail renvoie (**B82-028**).
  'auth.emailConfirmed.done': 'Rien d’autre à faire. Vous pouvez fermer cet onglet.',
  'auth.emailConfirmed.resend':
    'Connectez-vous : vous pourrez en demander un autre depuis les paramètres de votre compte.',
  'auth.invitation.oneUse':
    'Une invitation expire, ne sert qu’une seule fois et peut être retirée. Demandez-en une nouvelle.',
  'auth.goToSignIn': 'Aller à la connexion',
  'invitation.organization.unnamed': 'votre organisation',
  // Le sujet est une organisation, pas une personne : rien à accorder.
  'partners.organization.unnamed': 'Cette organisation',
  'partners.overview.unnamed': 'Vue d’ensemble',

  // Le reste des déclarations `label:` / `name:` sous `apps/web/components`
  // (**B82-038**). Les réemplois sont ceux du fichier anglais.
  'company.terms.dueOnReceipt': 'Payable à réception',
  'company.terms.net15': 'Net 15',
  'company.terms.net30': 'Net 30',
  'company.terms.net60': 'Net 60',
  'company.terms.prepaid': 'Prépayé',
  'company.role.ordering': 'Peut commander',
  'company.role.viewing': 'Consultation seulement',
  // Un rôle, pas une personne : rien à accorder (**B77-002**).
  'company.role.admin': 'Administration',
  'menu.target.home': 'Page d’accueil',
  'menu.target.collection': 'Collection',
  'menu.target.product': 'Produit',
  'menu.target.page': 'Page',
  'menu.target.blog': 'Blogue',
  'menu.target.policy': 'Politique',
  'menu.target.search': 'Recherche',
  'menu.target.http': 'Lien externe',
  'receiving.action.markOrdered': 'Marquer comme commandé',
  'receiving.action.markShipped': 'Marquer comme expédié',
  'app.health.calls': 'Appels',
  'app.health.yourErrors': 'Erreurs de votre côté',
  'app.health.ourErrors': 'Erreurs de notre côté',
  'app.health.deprecated': 'Obsolète',
  'app.logs.outcome.any': 'Tous les résultats',
  'app.logs.outcome.ok': 'Réussi',
  'app.logs.outcome.clientError': 'Erreur de l’application (4xx)',
  'app.logs.outcome.serverError': 'Erreur de la plateforme (5xx)',
  'app.logs.types.all': 'Tous les types ({count})',
  // Un catalogue est masculin : « Tous », « Publiés », « Archivés ».
  'catalogs.views.all': 'Tous',
  'catalogs.views.draft': 'Brouillons',
  'catalogs.views.published': 'Publiés',
  'catalogs.views.archived': 'Archivés',
  'developer.stores.tab.dev': 'Dév.',
  'developer.stores.tab.collaborations': 'Collaborations',
  'partnerStores.access.limited': 'Limité — le marchand choisit ce que vous pouvez atteindre',
  'partnerStores.access.full': 'Complet — tout dans la boutique',
  'partner.overview.clientStores': 'Boutiques clientes',
  'partner.overview.waiting': 'En attente d’un marchand',
  'partner.overview.built': 'Boutiques que vous avez créées',
  'partner.overview.apps': 'Applications',
  'app.overview.versions': 'Versions',
  'app.overview.functions': 'Fonctions',
  'app.overview.apiHealth': 'Santé de l’API',
  'app.overview.logs': 'Journaux',
  'app.overview.webhooks': 'Webhooks',
  'partner.focus.buildStores': 'Créer de nouvelles boutiques {brand} pour des clients',
  'partner.focus.buildApps': 'Créer des applications',
  'partner.focus.buildThemes': 'Créer des thèmes',
  'partner.focus.services': 'Offrir des services à des entreprises existantes',
  'partner.focus.other': 'Autre',
  'theme.align.left': 'Gauche',
  'theme.align.center': 'Centre',
  'theme.align.right': 'Droite',
  'themes.editor.chooseFrom': 'Choisir parmi {count}…',
  'themes.editor.addBlock.placeholder': 'Ajouter un bloc…',

  // label= / hint: / title: / helpText= restants sous apps/web/components.
  'app.health.hint.days': '{days} derniers jours',
  'app.health.hint.yourErrors': '4xx — l’application a mal demandé',
  'app.health.hint.ourErrors': '5xx — de notre côté',
  'app.health.hint.deprecated': 'Appels qui cesseront de fonctionner',
  'app.health.beingRemoved': 'En cours de retrait',
  'app.health.deprecation.one': '{name} — {count} appel',
  'app.health.deprecation.many': '{name} — {count} appels',
  'app.health.slowest': 'Points de terminaison les plus lents',
  'app.health.slowest.detail': '{ms} ms en moyenne sur {count}',
  'app.health.empty.title': 'Aucun appel pour l’instant',
  'app.health.empty.body':
    'Les requêtes apparaissent ici dès qu’un marchand installe cette application et qu’elle commence à fonctionner.',
  'app.health.column.when': 'Quand',
  'app.health.column.request': 'Requête',
  'app.health.column.status': 'Statut',
  'app.health.column.took': 'Durée',
  'app.health.resource.one': 'appel',
  'app.health.resource.many': 'appels',
  'app.overview.hint.versions':
    'Ce que cette application a demandé aux marchands d’approuver, et ce qu’ils ont approuvé.',
  'app.overview.hint.functions':
    'Le code que cette application exécute dans les décisions de la plateforme.',
  'app.overview.hint.apiHealth': 'Ce que cette application a appelé, et ce qui est revenu.',
  'app.overview.hint.logs': 'Chaque appel, filtrable par type et par résultat.',
  'app.overview.hint.webhooks':
    'Les sujets demandés par cette application, et si nous l’avons jointe.',
  'partner.overview.hint.clientStores': 'Vous y avez accès aujourd’hui',
  'partner.overview.hint.waiting': 'C’est à eux de décider, pas à vous',
  'partner.overview.hint.built': 'À vous jusqu’à ce que vous les transfériez',
  'partner.overview.hint.stores':
    'Boutiques de développement, transferts clients et boutiques où vous collaborez.',
  'partner.overview.hint.sales': 'Les marchands que vous avez recommandés, et ce qu’il en est advenu.',
  'partner.overview.hint.apps': 'Les applications que cette organisation publie.',
  'partner.overview.hint.themes': 'Les thèmes que vous proposez aux marchands.',
  'partner.overview.hint.payouts': 'Les gains issus des recommandations, et comment ils sont versés.',
  'partner.overview.hint.settings': 'L’organisation, ses membres et l’accès à l’API.',
  'company.hold': 'Mettre en attente',
  'company.resume': 'Reprendre les échanges',
  'company.close': 'Fermer le compte',
  'company.onHold.body':
    'Personne dans cette entreprise ne peut passer de commande tant qu’elle est en attente. La relation et ses conditions sont conservées — la reprise reprend exactement où elle s’était arrêtée.',
  'company.locations.help':
    'Les conditions appartiennent à un établissement, pas à l’entreprise — les sites d’un même groupe diffèrent réellement.',
  'company.locations.save': 'Enregistrer les établissements',
  'company.locations.add': 'Ajouter un établissement',
  'company.locations.default': 'Établissement par défaut',
  'company.locations.makeDefault': 'Définir par défaut',
  'company.contacts.save': 'Enregistrer les contacts',
  'company.contacts.add': 'Ajouter un contact',
  'company.contacts.empty': 'Personne ne peut encore agir pour cette entreprise.',
  'company.field.person': 'Personne',
  'company.field.paymentTerms': 'Conditions de paiement',
  'company.contacts.open': 'Ouvrir {name}',
  'menu.field.menuTitle': 'Titre du menu',
  'menu.item.untitled': 'Élément sans titre',
  'menu.item.add': 'Ajouter un élément de menu',
  'menu.item.addSub': 'Ajouter un sous-élément',
  'menu.saved.body': 'La navigation de votre boutique en ligne est à jour.',
  // Navigation: menu editor, module availability, mobile rail, search.
  'menu.target.article': 'Article de blog',
  'menu.field.label': 'Libellé',
  'menu.field.link': 'Lien',
  'menu.field.link.placeholder': 'Rechercher ou coller un lien',
  'menu.field.link.help': 'Choisissez une page de votre boutique, ou saisissez une adresse web, mailto: suivi d’un e-mail, ou # pour un titre sans lien.',
  'menu.pick.results': 'Liens correspondants',
  'menu.pick.none': 'Aucun résultat. Vérifiez l’orthographe ou saisissez une adresse web complète.',
  'menu.item.leadsTo': '{kind} : {title}',
  'menu.item.edit': 'Modifier',
  'menu.item.edit.title': 'Modifier l’élément de menu',
  'menu.item.apply': 'Appliquer les modifications',
  'menu.item.addAction': 'Ajouter',
  'menu.item.remove.title': 'Supprimer « {title} » ?',
  'menu.item.remove.body': 'La page vers laquelle il pointe n’est pas modifiée.',
  'menu.item.remove.nested': 'Les éléments imbriqués sont supprimés aussi. Les pages vers lesquelles ils pointent ne sont pas modifiées.',
  'menu.move.handle': 'Déplacer {title}',
  'menu.move.help': 'Faites glisser un élément par sa poignée, ou placez le focus sur la poignée et utilisez les flèches : haut et bas pour réordonner, droite pour imbriquer, gauche pour remonter d’un niveau.',
  'menu.move.done': 'Nouvelle position de {title} : {position} sur {total}, niveau {level}.',
  'menu.move.blocked': '{title} ne peut pas aller dans cette direction.',
  'menu.link.unpublished': 'Non publié',
  'menu.link.deleted': 'Supprimé',
  'menu.link.unavailable': 'Non disponible dans cette boutique',
  'menu.links.broken.title': 'Liens que les visiteurs ne peuvent pas ouvrir : {count}',
  'menu.links.broken.body': 'Ces éléments sont masqués sur votre boutique en ligne tant que leur contenu n’est pas publié ou qu’un autre lien n’est pas choisi.',
  'menu.handle.default': 'Ce menu est un menu par défaut, son identifiant ne peut donc pas changer.',
  'menu.handle.edit': 'Les thèmes retrouvent un menu par son identifiant. Si vous le changez, choisissez de nouveau le menu dans votre thème.',
  'menu.delete': 'Supprimer le menu',
  'menu.delete.title': 'Supprimer « {title} » ?',
  'menu.delete.body': 'Toute partie de votre thème qui affiche ce menu sera vide. Cette action est irréversible.',
  'menu.cancel': 'Annuler',
  'menu.error.stale': 'Une autre personne a modifié ce menu pendant que vous y travailliez. Rechargez la page pour voir sa version, puis refaites vos modifications.',
  'menu.error.itemInvalid': 'Ce menu n’a pas pu être enregistré : {field} est absent ou non valide.',
  'menu.error.targetMissing': '« {title} » pointe vers un contenu que cette boutique ne possède pas. Choisissez un autre lien.',
  'menu.error.handleProtected': '« {handle} » est un menu par défaut, son identifiant ne peut donc pas changer.',
  'menu.error.deleteProtected': '« {handle} » est un menu par défaut et ne peut pas être supprimé.',
  'menu.error.handleTaken': 'Un autre menu utilise déjà l’identifiant « {handle} ».',
  'nav.store.themes': 'Thèmes',
  'setup.title': 'Configurez votre boutique',
  'setup.progress': '{done} sur {total} terminées.',
  'setup.addProduct.label': 'Ajoutez votre premier produit',
  'setup.addProduct.description': 'Un titre et un prix suffisent pour commencer, le reste peut attendre.',
  'setup.nameStore.label': 'Donnez un nom à votre boutique',
  'setup.nameStore.description': 'Il apparaît sur votre site et dans vos e-mails.',
  'setup.payments.label': 'Configurez les paiements',
  'setup.payments.description': 'Choisissez comment vos clients vous paient avant d’ouvrir.',
  'setup.domain.label': 'Ajoutez un domaine personnalisé',
  'setup.domain.description': 'Une adresse à votre nom, que l’on reconnaît et qui inspire confiance.',
  'chrome.allSettings': 'Tous les paramètres',
  'setup.openStore.label': 'Ouvrir votre boutique',
  'setup.openStore.description': 'Elle reste privée d’ici là. Ensuite, tout le monde peut voir ce que vous avez publié.',
  'setup.writePage.label': 'Rédigez une page À propos',
  'setup.writePage.description': 'La page que l’on lit pour savoir qui vous êtes.',
  'setup.writePost.label': 'Rédigez votre premier article de blog',
  'setup.writePost.description': 'Ce sont les articles qui font revenir les lecteurs sur votre site.',
  'access.notHere.title': '{title} : non disponible pour cette boutique',
  'access.notHere.untitled': 'Cette page',
  'access.notHere.body': 'Cette fonctionnalité n’est pas activée pour cette boutique. Vos données sont conservées, et la page fonctionnera de nouveau si la fonctionnalité est activée.',
  'access.notHere.home': 'Aller à l’accueil',
  'access.off.title': '{title} : non disponible pour le moment',
  'access.off.body': 'Cette fonctionnalité est désactivée sur la plateforme. Vos données sont conservées, et la page fonctionnera de nouveau si la fonctionnalité est activée.',
  'chrome.openMenu': 'Ouvrir le menu',
  'chrome.closeMenu': 'Fermer le menu',
  'search.none.title': 'Aucun résultat pour « {term} »',
  'search.none.body': 'Vérifiez l’orthographe ou essayez avec moins de mots.',
  'search.start': 'Saisissez un mot dans la barre de recherche pour chercher dans cette boutique.',
  'search.seeAll': 'Tout afficher',
  'search.failed': 'Cette liste n’a pas pu être consultée.',
  'menu.error.titleRequired': 'Donnez un titre au menu.',
  'menu.error.handleInvalid': 'Un identifiant ne peut contenir que des lettres minuscules, des chiffres et des tirets.',
  'menu.error.tooDeep': 'Un menu peut avoir {levels} niveaux au maximum. Remontez les éléments les plus profonds d’un niveau.',
  'menu.error.labelRequired': 'Chaque élément de menu doit avoir un libellé.',
  'menu.error.repeated': '« {title} » figure deux fois dans ce menu. Supprimez l’un des deux.',
  'menu.error.badLink': '« {url} » n’est pas un lien que les visiteurs peuvent suivre. Utilisez une adresse web, mailto: suivi d’un e-mail, ou #.',
  'dashboard.empty.title': 'Rien à afficher pour le moment',
  'dashboard.empty.body': 'Des cartes apparaissent ici à mesure que des fonctionnalités sont activées pour cette boutique. S’il en manque, demandez à un administrateur de vérifier vos autorisations.',
  'dashboard.unavailable': 'Le calcul n’a pas abouti. Rechargez la page pour réessayer.',
  'dashboard.view': 'Voir',
  'dashboard.customers.subscribed.label': 'Abonnés aux e-mails',
  'dashboard.customers.subscribed.description': 'Seules ces personnes peuvent recevoir vos messages marketing.',
  'dashboard.customers.total-analytics.label': 'Clients',
  'dashboard.customers.total.label': 'Clients',
  'dashboard.catalog.unpublished.label': 'Sur aucun canal',
  'dashboard.catalog.unpublished.description': 'Des produits prêts que personne ne peut encore acheter.',
  'dashboard.catalog.total-products.label': 'Produits',
  'dashboard.catalog.collections.label': 'Collections',
  'dashboard.catalog.active-products.label': 'Produits actifs',
  'dashboard.catalog.active-products.description': 'Publiés et en vente en ce moment.',
  'dashboard.catalog.draft-products.label': 'Brouillons',
  'dashboard.catalog.draft-products.description': 'Commencés, mais pas encore en ligne.',
  'dashboard.inventory.needs-attention.label': 'Rupture de stock',
  'dashboard.inventory.needs-attention.description': 'Tant que ce nombre dépasse zéro, des ventes sont perdues.',
  'dashboard.inventory.stocked-positions.label': 'Stocks suivis',
  'dashboard.inventory.stocked-positions.description': 'Combinaisons de produit et d’emplacement dont le stock est compté.',
  'dashboard.inventory.out-of-stock.label': 'Rupture de stock',
  'dashboard.inventory.out-of-stock.description': 'Plus rien à vendre dans au moins un emplacement.',
  'dashboard.inventory.incoming.label': 'En commande',
  'dashboard.inventory.incoming.description': 'Bons de commande passés et pas encore entièrement reçus.',
  'dashboard.content.published-pages.label': 'Pages publiées',
  'dashboard.orders.quoted-awaiting-answer.label': 'Devis en attente de réponse',
  'dashboard.orders.quoted-awaiting-answer.description': 'Chiffrés et envoyés. Rien n’avance avant la réponse de l’acheteur.',
  'dashboard.orders.accepted.label': 'Devis acceptés',
  'dashboard.orders.declined.label': 'Refusés',
  'dashboard.orders.declined.description': 'À lire avant de modifier vos prix.',
  'dashboard.orders.awaiting-quote.label': 'En attente de devis',
  'dashboard.orders.awaiting-quote.description': 'Envoyées par un acheteur et pas encore chiffrées.',
  'menu.items': 'Éléments',
  'menu.translations.none':
    'Cette boutique publie uniquement en {language}. Ajoutez une autre langue pour traduire ce menu.',
  'menu.translations.title': 'Titre du menu traduit',
  'menu.translations.label': 'Libellé : {item}',
  'menu.translations.unsaved': 'Enregistrez d’abord le menu, puis traduisez cet élément.',
  'translation.addLanguage': 'Ajouter une langue dans les paramètres',
  'panel.translations.original': '{field} : le texte d’origine',
  'translation.refused': '{field} : {reason}',
  'translation.stale':
    'Quelqu’un d’autre a fait une modification pendant votre traduction. Chargez la version actuelle : ce que vous avez saisi est conservé, sauf pour les éléments supprimés.',
  'translation.reload': 'Charger la version actuelle',
  'panel.translations.language': 'Langue',
  'menu.empty': 'Ce menu est vide, rien n’apparaît donc dans la navigation de votre boutique.',
  'product.section.pricing': 'Tarification',
  'product.section.organization': 'Organisation du produit',
  'product.pricing.help':
    'Les montants sont stockés en unités mineures entières exactes en {currency} ; ce que vous saisissez est analysé, jamais arrondi via un flottant.',
  'product.status.help':
    'La publication est une transition contrôlée : un produit archivé doit d’abord être désarchivé, et un produit sans prix ne peut pas être mis en ligne.',
  'product.conflict':
    '{error} Rechargez pour voir la version actuelle, puis réappliquez votre modification.',
  'product.when.now': 'à l’instant',
  'product.when.minutes': 'il y a {count} min',
  'product.when.hours': 'il y a {count} h',
  'product.when.days': 'il y a {count} j',
  'receiving.field.received': 'Reçu',
  'receiving.field.received.help': 'Total reçu',
  'draft.field.product': 'Produit',
  'request.field.price': 'Votre prix unitaire ({currency})',
  'request.section.items': 'Articles ({count})',
  'request.section.note': 'Note de l’acheteur',
  'request.section.buyer': 'Acheteur',
  'catalog.field.name': 'Nom',
  'catalog.field.description': 'Description',
  'catalog.field.line': 'Ligne',
  'catalog.field.code': 'Code',
  'catalog.field.currency': 'Devise',
  'catalog.field.name.help':
    'Le nom que vous et vos marchands utiliserez. Son adresse en est dérivée et ne change pas si vous le renommez.',
  'catalog.field.description.help': 'Facultatif. Ce qu’il contient, et à qui il s’adresse.',
  'catalog.column.updated': 'Mis à jour',
  'app.function.runsAt': 'S’exécute à',
  'store.home.products': 'Produits',
  'store.home.active': 'Actifs',
  'store.home.drafts': 'Brouillons',
  'partner.agencyName': 'Nom de l’agence',
  'partner.agencyName.help':
    'Affiché aux marchands lorsque vous leur demandez l’accès à leur boutique.',
  'customer.field.firstName': 'Prénom',
  'customer.field.lastName': 'Nom',
  'customer.field.email': 'E-mail',
  'customer.field.phone': 'Téléphone',
  'customer.field.taxExempt': 'Exonéré de taxe',
  'customer.field.email.help':
    'L’e-mail identifie l’acheteur et sert à dédoublonner les fiches ; le modifier est une fusion, pas une correction.',
  'customer.section.marketing': 'Marketing',
  'customer.section.activity': 'Activité',
  'customer.consent.sms': 'SMS',
  'app.version.notes': 'Notes de version',
  'app.version.notes.help':
    'Les marchands les voient lorsqu’une version plus large leur demande d’approuver à nouveau.',
  'app.version.webhooks': 'Version de l’API des webhooks',
  'app.version.webhooks.help':
    'La forme de charge utile attendue par cette version. Figée par version, pour qu’un déplacement ne change pas les livraisons des marchands restés sur une version antérieure.',
  'app.version.name': 'Nom de la version',
  'app.scope.needsApproval': '{name} (approbation requise)',
  'scope.reason': 'Motif',
  'scope.reason.help':
    'Obligatoire pour refuser. Le partenaire le lit, il doit donc indiquer ce qui changerait la réponse.',
  'app.logs.filter.type': 'Type',
  'app.logs.filter.outcome': 'Résultat',
  'app.logs.column.when': 'Quand',
  'app.logs.column.type': 'Type',
  'app.logs.column.request': 'Requête',
  'app.logs.column.status': 'Statut',
  'app.logs.column.took': 'Durée',
  'app.logs.column.store': 'Boutique',
  'article.field.content': 'Contenu',
  'article.field.content.help': 'La publication exige un contenu.',
  'article.field.publishDate': 'Date de publication',
  'article.field.publishDate.help':
    'Laissez vide pour publier tout de suite. Une date future la planifie.',
  'explorer.field.area': 'Domaine',
  'explorer.field.path': 'Chemin',
  'explorer.field.path.help': 'Remplacez tout ce qui est entre accolades par un identifiant réel.',
  'explorer.field.body': 'Corps',
  // Les boutiques et les utilisateurs, côté opérateur.
  'access.denied.storeSuspended': 'Cette boutique est suspendue. Contactez l’assistance pour en savoir plus.',
  'store.suspended.title': '{name} est suspendue',
  'store.suspended.body': 'Son administration et sa boutique en ligne sont indisponibles, et rien n’y a été supprimé. Pour en connaître la raison ou demander sa réactivation, écrivez-nous.',
  'store.suspended.bodyNoAddress': 'Son administration et sa boutique en ligne sont indisponibles, et rien n’y a été supprimé. La personne qui gère cette plateforme peut vous en donner la raison et la réactiver.',
  'store.suspended.others': 'Ouvrir une autre boutique',
  'platform.stores.title': 'Boutiques',
  'platform.stores.singular': 'boutique',
  'platform.stores.plural': 'boutiques',
  'platform.stores.this': 'cette boutique',
  'platform.users.title': 'Utilisateurs',
  'platform.users.singular': 'utilisateur',
  'platform.users.plural': 'utilisateurs',
  'platform.users.operator': 'Opérateur',
  'platform.users.you': 'Vous',
  'platform.signup.title': 'Qui peut créer un compte ?',
  'platform.signup.save': 'Enregistrer',
  'platform.signup.now.anyone': 'Nouveaux comptes : tout le monde',
  'platform.signup.now.invited': 'Nouveaux comptes : sur invitation',
  'platform.signup.anyone': 'Tout le monde',
  'platform.signup.anyone.help': 'Toute personne qui peut ouvrir la page d’inscription peut créer un compte et sa propre boutique.',
  'platform.signup.invited': 'Personnes invitées uniquement',
  'platform.signup.invited.help': 'La page d’inscription est fermée. Un nouveau compte demande une invitation d’une boutique ou d’une organisation. Les comptes existants sont conservés.',
  'platform.column.store': 'Boutique',
  'platform.column.stores': 'Boutiques',
  'platform.column.organization': 'Organisation',
  'platform.column.status': 'Statut',
  'platform.column.created': 'Création',
  'platform.column.user': 'Utilisateur',
  'platform.column.action': 'Action',
  'platform.storeStatus.active': 'Active',
  'platform.storeStatus.paused': 'Suspendue',
  'platform.storeStatus.closed': 'Fermée',
  'platform.userStatus.active': 'Actif',
  'platform.userStatus.invited': 'Invité',
  'platform.userStatus.suspended': 'Suspendu',
  'platform.userStatus.closed': 'Fermé',
  'platform.membershipStatus.pending': 'Invité',
  'platform.membershipStatus.undelivered': 'Invitation non remise',
  'platform.membershipStatus.revoked': 'Retiré',
  'platform.domainStatus.verified': 'Vérifié',
  'platform.domainStatus.pending': 'En attente',
  'platform.domainStatus.failed': 'Échec',
  'platform.domain.primary': 'Principal',
  'platform.decidedBy.platform': 'Plateforme',
  'platform.decidedBy.store': 'Boutique',
  'platform.decidedBy.plan': 'Forfait',
  'platform.decidedBy.default': 'Par défaut',
  'platform.decidedBy.undecided': 'Jamais décidé',
  'platform.stores.modules': 'Modules',
  'platform.stores.module.on': 'Activé pour cette boutique',
  'platform.stores.module.off': 'Désactivé pour cette boutique',
  'platform.stores.module.decidedBy': 'Décidé par : {who}',
  'platform.stores.module.public':
    'Toutes les boutiques l’ont ; il ne peut donc pas être retiré ici à une seule. Pour cela, réservez-le d’abord aux boutiques choisies.',
  'platform.stores.module.offEverywhere':
    'Désactivé pour toutes les boutiques ; il ne peut donc pas être donné ici à une seule. Pour cela, réservez-le d’abord aux boutiques choisies.',
  'platform.stores.module.undecided':
    'Personne ne l’a encore diffusé. Pour le donner à cette boutique, réservez-le d’abord aux boutiques choisies.',
  'platform.stores.module.listed': 'Réservé aux boutiques choisies, dont celle-ci.',
  'platform.stores.module.notListed': 'Réservé aux boutiques choisies. Celle-ci n’en fait pas partie.',
  'platform.stores.module.waiting': 'Cette boutique est sur sa liste et l’aura dès qu’il sera ouvert aux boutiques choisies.',
  'platform.stores.module.changeRelease': 'Modifier la diffusion de {module}',
  'platform.stores.module.give': 'Donner l’accès',
  'platform.stores.module.give.name': 'Donner à {store} l’accès à {module}',
  'platform.stores.module.given': '{store} a maintenant accès à {module}.',
  'platform.stores.module.remove': 'Retirer l’accès',
  'platform.stores.module.remove.name': 'Retirer à {store} l’accès à {module}',
  'platform.stores.module.remove.title': 'Retirer {module} à {store} ?',
  'platform.stores.module.remove.body':
    '{store} perd l’accès à {module} dès maintenant : les écrans d’administration et ce qui s’affiche dans la boutique en ligne. Les données restent, et les autres boutiques gardent leur accès.',
  'platform.stores.module.taken': '{store} n’a plus accès à {module}.',
  'platform.stores.module.conflict': 'Rien n’a changé pour cette boutique. Chargez l’état actuel pour voir la modification, puis réessayez.',
  'platform.stores.summary': 'Résumé',
  'platform.stores.owner': 'Propriétaire',
  'platform.stores.noOwner': 'Aucun propriétaire actif',
  'platform.stores.plan': 'Forfait',
  'platform.stores.noPlan': 'Aucun forfait n’est encore configuré',
  'platform.stores.domains': 'Domaines',
  'platform.stores.noDomains': 'Aucun domaine connecté',
  'platform.stores.history': 'Historique des opérateurs',
  'platform.stores.history.empty': 'Aucun opérateur n’a modifié cette boutique.',
  'platform.stores.history.by': '{actor}, {at} UTC',
  'platform.stores.suspendedBanner': 'Cette boutique est suspendue',
  'platform.stores.notFound.body': 'Vérifiez l’adresse, ou cherchez la boutique dans la liste.',
  'platform.stores.notFound.action': 'Voir toutes les boutiques',
  'platform.stores.noReason': 'Aucun motif n’a été consigné.',
  'platform.action.store.suspended': 'Suspendue',
  'platform.action.store.reactivated': 'Réactivée',
  'platform.suspend': 'Suspendre',
  'platform.reactivate': 'Réactiver',
  'platform.cancel': 'Annuler',
  'platform.tenancy.reason.help': 'Conservé dans l’historique des opérateurs. Ni les marchands ni les visiteurs ne le voient.',
  'platform.stores.suspend.title': 'Suspendre {name} ?',
  'platform.stores.suspend.body': 'Sa boutique en ligne et son administration s’arrêtent immédiatement, pour toutes les personnes qui y travaillent. Rien n’est supprimé.',
  'platform.stores.reactivate.title': 'Réactiver {name} ?',
  'platform.stores.reactivate.body': 'Sa boutique en ligne et son administration rouvrent immédiatement.',
  'platform.users.suspend.title': 'Suspendre {name} ?',
  'platform.users.suspend.body': 'Cette personne est déconnectée partout et ne peut plus se connecter. Ses boutiques restent ouvertes.',
  'platform.users.reactivate.title': 'Réactiver {name} ?',
  'platform.users.reactivate.body': 'Cette personne peut de nouveau se connecter. Les sessions fermées le restent.',
  'platform.refusal.reasonRequired': 'Indiquez un motif.',
  'platform.refusal.reasonTooLong': 'Limitez le motif à {max} caractères.',
  'platform.refusal.unknownFilter': '« {filter} » n’est pas pris en charge ici.',
  'platform.refusal.storeNotFound': 'Cette boutique n’existe pas.',
  'platform.refusal.userNotFound': 'Cet utilisateur n’existe pas.',
  'platform.refusal.storeStatus': 'Le statut de cette boutique a déjà changé. Rechargez la page pour le voir.',
  'platform.refusal.userStatus': 'Le statut de cet utilisateur a déjà changé. Rechargez la page pour le voir.',
  'platform.refusal.self': 'Vous ne pouvez pas suspendre votre propre compte.',
  'platform.refusal.lastOperator': 'C’est le dernier opérateur capable de gérer les utilisateurs : ce compte ne peut pas être suspendu.',
  'platform.reason': 'Motif',
  'platform.modules.reason.help':
    'Consigné avec le module, pour que le prochain opérateur sache pourquoi il est désactivé.',
  'platform.apps.column.app': 'Application',
  'platform.apps.column.status': 'Statut',
  'platform.apps.column.stores': 'Boutiques',
  'auth.field.email': 'E-mail',
  'auth.field.password': 'Mot de passe',
  'auth.field.password.confirm': 'Confirmer le mot de passe',
  'auth.field.password.new': 'Nouveau mot de passe',
  'auth.field.password.create': 'Créer un mot de passe',
  'auth.field.password.help': 'Au moins {min} caractères, et différent de votre adresse e-mail.',
  'auth.field.firstName': 'Prénom',
  'auth.field.lastName': 'Nom',
  'auth.field.recovery': 'Code de récupération',
  'auth.field.verification': 'Code de vérification',
  'auth.signup.email.title': 'Créez votre compte',
  'auth.signup.email.sub': 'Commencez par votre adresse e-mail. Elle vous servira à vous connecter à {brand}.',
  'auth.haveAccount': 'Vous avez déjà un compte ?',
  'auth.login.do': 'Se connecter',
  'store.create.title': 'Créez votre boutique',
  'auth.signup.store.title': 'Créez votre compte',
  'auth.signup.store.sub': 'Configurez votre boutique sur {brand}. Aucune carte requise.',
  'auth.signup.partner.title': 'Créer un compte',
  'auth.signup.partner.sub': 'Votre compte vous permettra de devenir partenaire de {brand}.',
  'auth.invitedOnly.title': 'Les comptes se font sur invitation',
  'auth.invitedOnly.body': 'Vous ne pouvez pas vous inscrire ici de vous-même. Si quelqu’un vous a invité, ouvrez le lien de l’e-mail reçu. Si vous avez déjà un compte, connectez-vous.',
  'auth.invitedOnly.note': 'Les nouveaux comptes se font sur invitation. Si vous avez été invité, ouvrez d’abord le lien reçu par e-mail.',
  'store.start.post': 'Écrire un article de blog',
  'store.start.page': 'Créer une page',
  'store.start.design': 'Choisir un design',
  'store.start.sell': 'Ajouter un produit à vendre',
  'store.create.defaultName': 'Ma boutique',
  'store.create.submit': 'Créer la boutique',
  'store.create.creating': 'Création…',
  'store.create.skip': 'Je le ferai plus tard',
  'store.create.private': 
    'Votre nouvelle boutique est privée : personne ne peut encore la visiter. Ouvrez-la à tous, ou donnez un mot de passe aux visiteurs, dans Boutique en ligne > Préférences.',
  'store.create.name': 'Comment souhaitez-vous appeler votre boutique ?',
  'store.create.name.help':
    'Vous pourrez le modifier à tout moment. Nous choisirons une adresse web pour vous.',
  'createOrg.businessName.help':
    'C’est ainsi que votre entreprise apparaît aux marchands {brand}.',
  'createForm.help.empty':
    'Rien à choisir pour l’instant — ajoutez-en un dans Paramètres d’abord.',
  'themes.editor.search': 'Rechercher des {noun}',
  'themes.editor.handlePerLine': 'Un identifiant par ligne.',
  'themes.editor.noun.products': 'produits',
  'themes.editor.noun.collections': 'collections',
  'themes.editor.noun.pages': 'pages',
  'themes.editor.noun.blogs': 'blogues',
  'themes.editor.noun.articles': 'billets',
  'themes.editor.noun.menus': 'menus',
  'themes.editor.noun.records': 'enregistrements',
  'import.column.line': 'Ligne',
  'import.column.product': 'Produit',
  'import.column.result': 'Résultat',
  'webhooks.monitor.topic': 'Sujet',
  'webhooks.monitor.endpoint': 'Point de terminaison',
  'webhooks.monitor.store': 'Boutique',
  'webhooks.monitor.state': 'État',
  'webhooks.monitor.outcome': 'Résultat',
  'webhooks.monitor.attempts': 'Tentatives',
  'webhooks.monitor.when': 'Quand',
  'partnerStores.column.store': 'Boutique',
  'partnerStores.column.access': 'Accès',
  'partnerStores.column.reach': 'Ce que vous pouvez atteindre',

  'order.placed.notRecorded': 'Non consigné',
  'order.payment.subtotal': 'Sous-total',
  'order.payment.discount': 'Remise',
  'order.payment.discountCode': 'Remise · {code}',
  'order.payment.delivery': 'Livraison',
  'order.payment.tax': 'Taxe',
  'order.tax.notCalculated': 'Non calculée',
  'order.tax.notApplicable': 'Sans objet',
  'order.customer.noEmail': 'Aucun e-mail consigné',
  'order.customer.email': 'Écrire au client',
  'customer.marketing.help':
    'Seul un abonnement explicite autorise le marketing. « Non demandé » et « en attente » ne sont pas un consentement, et ceci se change tout seul plutôt qu’avec le reste du formulaire.',
  'customer.consent.set': 'Consentement {channel} réglé à {state}.',
  'customer.consent.subscribe': 'Abonner',
  'customer.consent.unsubscribe': 'Désabonner',
  'customer.consent.unreachable.email':
    'Aucune adresse e-mail au dossier — un abonnement n’enverrait rien, il est donc refusé.',
  'customer.consent.unreachable.sms':
    'Aucun numéro de téléphone au dossier — un abonnement n’enverrait rien, il est donc refusé.',
  'customer.activity.account': 'Compte',
  'request.lines.none': 'Aucun article sur cette demande pour l’instant.',
  'request.subtotal.excludes':
    'Hors taxe et livraison — cette plateforme ne calcule encore ni l’une ni l’autre.',
  'request.buyer.noName': 'Aucun nom',
  'request.buyer.noEmail': 'Aucun e-mail',
  'request.buyer.submitted': 'Soumise le {date}',
  'request.quote.validUntil':
    'Offre valable jusqu’au {date}. Ensuite, l’acheteur doit en demander une nouvelle.',
  'request.action.submit': 'Soumettre',
  'request.action.sendQuote': 'Envoyer l’offre',
  'request.action.priceFirst': 'Fixez d’abord le prix de chaque ligne.',
  'request.action.accept': 'Consigner l’acceptation',
  'request.action.decline': 'Refuser',
  'request.accepted.later':
    'Acceptée. En faire une commande demande le paiement, qui arrive dans une phase ultérieure.',
  'request.submitted': 'Soumise.',
  'request.quoteSent': 'Offre envoyée.',
  'request.accepted': 'Acceptée.',
  'request.line.list': '{quantity} × {price} catalogue',
  'request.line.discounted': 'Remisé',
  'request.line.update': 'Mettre à jour',
  'request.line.setPrice': 'Fixer le prix',
  'request.line.quoted': 'Offert à {price} l’unité · {total}',
  'request.extension.delivery': 'Estimation de livraison',

  // The operator's module releases, and the landing page that leads to them.
  'platform.nav.label': 'Écrans de la plateforme',
  'platform.nav.stores': 'Boutiques',
  'platform.nav.users': 'Utilisateurs',
  'platform.home.title': 'Plateforme',
  'platform.home.subtitle': 'Tout ce qui est ici agit sur l’ensemble des boutiques.',
  'platform.home.releases': 'Diffusion des modules',
  'platform.home.count': '{state} : {count}',
  'platform.home.modules': 'Choisissez quelles boutiques peuvent utiliser chaque module.',
  'platform.home.stores': 'Trouvez n’importe quelle boutique de la plateforme.',
  'platform.home.users': 'Trouvez n’importe quelle personne ayant un compte.',
  'platform.home.apps': 'Consultez toutes les applications et suspendez-en une.',
  'platform.home.reviews': 'Répondez aux applications qui demandent un accès sensible.',
  'platform.home.explorer': 'Essayez l’API en tant qu’opérateur.',
  'platform.resource.modules': 'les modules',
  'platform.resource.module': 'ce module',
  'platform.resource.stores': 'les boutiques',
  // Signed-out screens.
  'error.serverFailed': 'Un problème est survenu de notre côté. Réessayez dans un instant.',
  'signIn.passkey': 'La connexion par clé d’accès',
  'auth.continueWithEmail': 'Continuer avec l’e-mail',
  'auth.verifyCode': 'Vérifier',
  'auth.useAuthenticator': 'Utiliser plutôt votre application d’authentification',
  'auth.useRecoveryCode': 'Utiliser un code de récupération',
  'auth.forgotPassword': 'Mot de passe oublié ?',
  'auth.differentEmail': 'Utiliser une autre adresse e-mail',
  'auth.emailAddress': 'Adresse e-mail',
  'auth.changeEmail': 'Modifier',
  'auth.createAccount': 'Créer un compte',
  'auth.resetSent.help': 'Le lien fonctionne pendant 30 minutes et une seule fois. S’il n’arrive pas, vérifiez l’adresse et réessayez.',
  'auth.backToSignIn': 'Retour à la connexion',
  'auth.emailMeLink': 'M’envoyer un lien',
  'auth.askNewLink': 'Demander un nouveau lien',
  'auth.signsOutElsewhere': 'Changer votre mot de passe vous déconnecte partout ailleurs.',
  'auth.changePassword': 'Changer le mot de passe',
  'auth.invitation': 'Votre invitation',
  'auth.confirmEmail': 'Confirmer votre adresse e-mail',
  'auth.error.credentials': 'Adresse e-mail ou mot de passe incorrect.',
  'auth.error.inactive': 'Ce compte n’est pas actif.',
  'auth.error.invitedOnly': 'Les nouveaux comptes se font sur invitation. Si vous avez été invité, ouvrez le lien reçu par e-mail.',
  'auth.error.codeUsed': 'Ce code a déjà servi. Attendez le suivant dans votre application.',
  'auth.error.startAgain': 'Cette connexion n’est plus ouverte. Recommencez.',
  'auth.link.invalid': 'Ce lien n’est pas valide. Demandez-en un nouveau.',
  'auth.link.expired': 'Ce lien a expiré. Demandez-en un nouveau.',
  'auth.link.used': 'Ce lien a déjà été utilisé. Demandez-en un nouveau si vous en avez encore besoin.',
  'auth.link.revoked': 'Ce lien n’est plus valide : un plus récent a été envoyé. Utilisez l’e-mail le plus récent.',
  'invitation.for': 'Cette invitation est destinée à {email}.',
  'invitation.haveAccount': 'Vous avez déjà un compte : il n’y a rien à configurer. En acceptant, vous y ajoutez cette organisation.',
  'invitation.setPassword': 'Définir le mot de passe et rejoindre',
  'invitation.accept': 'Accepter l’invitation',
  'invitation.error.closed': 'Cette invitation n’est plus ouverte.',
  'invitation.error.invalid': 'Ce lien d’invitation n’est pas valide.',
  'invitation.error.used': 'Cette invitation a déjà été utilisée.',
  'invitation.error.expired': 'Cette invitation a expiré. Demandez-en une nouvelle.',
  'invitation.error.withdrawn': 'Cette invitation a été retirée.',
  'invitation.error.password': 'Choisissez un mot de passe pour pouvoir vous connecter.',
  'password.advice.minimum': 'Au moins {min} caractères.',
  'password.advice.strong': 'Assez long pour être difficile à deviner.',
  'password.advice.more': 'Quelques caractères de plus le renforceraient.',
  'password.advice.longer': 'Mieux vaut plus long que plus de symboles.',
  'password.advice.phrase': 'Mieux vaut plus long que plus de symboles : essayez une phrase facile à retenir.',
  'platform.retry': 'Réessayer',
  'platform.retrying': 'Nouvel essai…',
  // --- blog and page screens (the shared form, lists and bulk actions) ---
  'cms.cancel': 'Annuler',
  'platform.leave.title': 'Quitter sans enregistrer ?',
  'platform.leave.body': 'Vos modifications sur cette page n’ont pas été enregistrées.',
  'platform.leave.stay': 'Continuer la modification',
  'platform.leave.confirm': 'Quitter sans enregistrer',
  'unsaved.device.title': 'Texte non enregistré du {when}',
  'unsaved.device.body': 'Il a été conservé sur cet appareil quand ce formulaire a été fermé sans enregistrer. Rétablissez-le pour reprendre où vous en étiez. Rien n’est enregistré tant que vous n’enregistrez pas.',
  'unsaved.device.behind': 'Ce contenu a été enregistré ou modifié depuis : le texte ne le remplacera pas. Copiez-le si vous en avez encore besoin.',
  'unsaved.device.locked': 'Vous ne pouvez plus modifier ce contenu : le texte n’est donc pas rétabli. Copiez-le si vous en avez encore besoin.',
  'unsaved.device.partly': 'Une partie a été enregistrée ou modifiée depuis. Elle n’est pas rétablie, mais vous pouvez la copier.',
  'unsaved.device.restore': 'Rétablir',
  'unsaved.device.copy': 'Copier le texte',
  'unsaved.device.delete': 'Supprimer',
  // Le nom de chaque module pour l’opérateur. Par identifiant, sans toucher aux manifestes.
  'platform.moduleName.platform': 'Plateforme',
  'platform.moduleAbout.platform':
    'La disponibilité des modules et les réglages par niveau : les commandes de l’opérateur.',
  'platform.moduleName.apps': 'Applications',
  'platform.moduleAbout.apps':
    'Les applications tierces, leurs installations et les jetons qu’elles utilisent.',
  'platform.moduleName.auth': 'Identité',
  'platform.moduleAbout.auth':
    'Les utilisateurs, organisations, entités juridiques, boutiques, appartenances et rôles.',
  'platform.moduleName.billing': 'Facturation des applications',
  'platform.moduleAbout.billing':
    'Comment les applications tierces facturent les marchands par l’intermédiaire de la plateforme.',
  'platform.moduleName.functions': 'Fonctions',
  'platform.moduleAbout.functions':
    'Du WebAssembly tiers, exécuté dans un environnement isolé.',
  'platform.moduleName.storefront': 'Boutique en ligne',
  'platform.moduleAbout.storefront':
    'Le site public : les thèmes, les modèles et les adresses où arrivent les visiteurs.',
  'platform.moduleName.ads': 'Publicité des applications',
  'platform.moduleAbout.ads':
    'Les demandes des partenaires pour promouvoir leurs applications, et la réponse de la plateforme.',
  'platform.moduleName.catalog': 'Produits',
  'platform.moduleAbout.catalog':
    'Les produits, variantes et collections d’une boutique.',
  'platform.moduleName.catalogs': 'Catalogues partenaires',
  'platform.moduleAbout.catalogs':
    'Ce que propose un partenaire : des ensembles de produits préparés pour les marchands avec lesquels il travaille.',
  'platform.moduleName.checkout': 'Paiement de la commande',
  'platform.moduleAbout.checkout':
    'La dernière étape entre le panier et la commande : adresse, livraison, paiement.',
  'platform.moduleName.content': 'Contenu',
  'platform.moduleAbout.content':
    'Les pages et les types de contenu définis par le marchand.',
  'platform.moduleName.customers': 'Clients',
  'platform.moduleAbout.customers':
    'Les acheteurs, leurs consentements, leurs adresses et les segments.',
  'platform.moduleName.delivery': 'Livraison',
  'platform.moduleAbout.delivery':
    'Comment les articles arrivent chez le client : les tarifs du marchand et les transporteurs qui les chiffrent.',
  'platform.moduleName.developer': 'Développeur',
  'platform.moduleAbout.developer':
    'Ce que fait un développeur : les applications qu’il crée et les catalogues qu’il publie.',
  'platform.moduleName.discounts': 'Réductions',
  'platform.moduleAbout.discounts':
    'Les codes saisis au moment de payer, et ce qu’ils retirent du panier.',
  'platform.moduleName.distribution': 'Distribution',
  'platform.moduleAbout.distribution':
    'Ce que vend un partenaire : ses recommandations, ses thèmes et ce qui lui est versé.',
  'platform.moduleName.files': 'Fichiers',
  'platform.moduleAbout.files':
    'La médiathèque : ce que le marchand a importé, et où c’est conservé.',
  'platform.moduleName.giftCards': 'Cartes-cadeaux',
  'platform.moduleAbout.giftCards':
    'Des soldes déjà payés à la boutique, utilisés au moment de payer.',
  'platform.moduleName.inventory': 'Stocks',
  'platform.moduleAbout.inventory':
    'Les emplacements, niveaux de stock, bons de commande et transferts.',
  'platform.moduleName.orders': 'Demandes',
  'platform.moduleAbout.orders':
    'Les demandes de devis : ce que l’acheteur a demandé et ce que le marchand a proposé.',
  'platform.moduleName.payments': 'Paiements',
  'platform.moduleAbout.payments':
    'Les prestataires de paiement installés par le marchand, et les sessions qui font circuler l’argent.',

  'platform.modules.subtitle': 'À qui chaque module est ouvert.',
  'platform.modules.warning':
    'La diffusion choisie ici l’emporte sur le réglage de chaque boutique. Une boutique ne peut pas activer un module qui ne lui a pas été ouvert.',
  'platform.modules.search': 'Rechercher un module',
  'platform.modules.filter': 'État de diffusion',
  'platform.modules.filter.all': 'Tous les états',
  'platform.modules.state.off': 'Désactivé',
  'platform.modules.state.selected': 'Boutiques choisies',
  'platform.modules.state.public': 'Public',
  'platform.modules.count': '{shown} sur {total} affichés',
  'platform.modules.none': 'Aucun module trouvé',
  'platform.modules.none.help': 'Essayez une autre recherche ou un autre état.',
  'platform.modules.needs': 'Dépend de : {names}',
  'platform.modules.neededBy': 'Nécessaire à : {names}',
  'platform.modules.offBecause': 'Désactivé, motif : {reason}',
  'platform.modules.fixed': 'Ce module ne peut pas être modifié.',
  'platform.modules.fixed.noReason':
    'La plateforme en a besoin pour fonctionner et pour réactiver les autres modules.',
  'platform.moduleFixed.platform': 'C’est ce module qui active et désactive les autres.',
  'platform.moduleFixed.auth': 'Sans lui, personne ne pourrait se connecter, même pour le réactiver.',
  'platform.modules.reach.off': 'Aucune boutique',
  'platform.modules.reach.public': 'Toutes les boutiques',
  'platform.modules.stores.one': '1 boutique',
  'platform.modules.stores.many': '{count} boutiques',
  'platform.module.notFound': 'Aucun module de ce nom n’est chargé sur cette plateforme.',
  'platform.module.release': 'Diffusion',
  'platform.module.release.off.help': 'Aucune boutique ne peut utiliser ce module.',
  'platform.module.release.selected.help':
    'Seules les boutiques de votre liste peuvent l’utiliser.',
  'platform.module.release.public.help': 'Toutes les boutiques peuvent l’utiliser.',
  'platform.module.reason': 'Motif de la désactivation',
  'platform.module.reason.missing': 'Indiquez un motif avant de désactiver ce module.',
  'platform.module.listSavedOnly':
    'La liste des boutiques a été enregistrée. L’état de diffusion n’a pas changé.',
  'platform.module.about': 'Portée et dépendances',
  'platform.module.dependsOn': 'Dépend de',
  'platform.module.dependsOn.none': 'Ce module ne dépend d’aucun autre.',
  'platform.module.requiredBy': 'Nécessaire à',
  'platform.module.requiredBy.none': 'Aucun autre module ne dépend de celui-ci.',
  'platform.impact.title': 'À l’enregistrement',
  'platform.impact.losing.none': 'Aucune boutique ne perd l’accès.',
  'platform.impact.losing.all': 'Toutes les boutiques perdent l’accès.',
  'platform.impact.losing.allExcept': 'Toutes les boutiques perdent l’accès, sauf : {names}.',
  'platform.impact.losing.allExcept.count':
    'Toutes les boutiques perdent l’accès, sauf : {names} et {count} de plus.',
  'platform.impact.losing.allExcept.more':
    'Toutes les boutiques perdent l’accès, sauf : {names} et les autres de la liste.',
  'platform.impact.losing.allExcept.unlisted':
    'Toutes les boutiques perdent l’accès, sauf celles déjà sur la liste.',
  'platform.impact.losing.named': 'Ces boutiques perdent l’accès : {names}.',
  'platform.impact.losing.named.count':
    'Ces boutiques perdent l’accès : {names} et {count} de plus.',
  'platform.impact.losing.named.more':
    'Ces boutiques perdent l’accès : {names} et les autres de la liste.',
  'platform.impact.losing.named.unlisted': 'Toutes les boutiques de la liste perdent l’accès.',
  'platform.impact.gaining.all': 'Toutes les boutiques obtiennent l’accès.',
  'platform.impact.gaining.allExcept':
    'Toutes les boutiques obtiennent l’accès. Celles-ci l’ont déjà : {names}.',
  'platform.impact.gaining.allExcept.count':
    'Toutes les boutiques obtiennent l’accès. Celles-ci l’ont déjà : {names} et {count} de plus.',
  'platform.impact.gaining.allExcept.more':
    'Toutes les boutiques obtiennent l’accès. Celles-ci l’ont déjà : {names} et les autres de la liste.',
  'platform.impact.gaining.allExcept.unlisted':
    'Toutes les boutiques qui ne sont pas déjà sur la liste obtiennent l’accès.',
  'platform.impact.gaining.named': 'Ces boutiques obtiennent l’accès : {names}.',
  'platform.impact.gaining.named.count':
    'Ces boutiques obtiennent l’accès : {names} et {count} de plus.',
  'platform.impact.gaining.named.more':
    'Ces boutiques obtiennent l’accès : {names} et les autres de la liste.',
  'platform.impact.gaining.named.unlisted': 'Toutes les boutiques de la liste obtiennent l’accès.',
  'platform.impact.dependents':
    'Ces modules en dépendent : {names}. La modification est refusée tant que l’un d’eux est ouvert à une boutique qui perdrait l’accès : modifiez-les d’abord.',
  'platform.impact.dependents.none': 'Aucun autre module n’en dépend.',
  'platform.confirm.cancel': 'Annuler',
  'platform.confirm.off': 'Désactiver {name} ?',
  'platform.confirm.off.action': 'Désactiver',
  'platform.confirm.selected': 'Réserver {name} aux boutiques choisies ?',
  'platform.confirm.selected.action': 'Enregistrer la diffusion',
  'platform.confirm.public': 'Ouvrir {name} à toutes les boutiques ?',
  'platform.confirm.public.action': 'Ouvrir à toutes les boutiques',
  'platform.picker.title': 'Boutiques choisies',
  'platform.picker.pending': 'Boutiques à ajouter à l’enregistrement',
  'platform.picker.toAdd': 'Pas encore enregistrée',
  'platform.picker.toRemove': 'Sera retirée',
  'platform.picker.searchList': 'Rechercher dans les boutiques choisies',
  'platform.picker.empty': 'Aucune boutique sur la liste pour l’instant.',
  'platform.picker.noMatch': 'Aucune boutique ne correspond à « {query} ».',
  'platform.picker.more': 'Afficher plus de boutiques',
  'platform.picker.results': 'Boutiques trouvées',
  'platform.picker.add': 'Trouver une boutique à ajouter',
  'platform.picker.add.help': 'Recherchez par nom ou par identifiant.',
  'platform.picker.add.action': 'Ajouter',
  'platform.picker.add.name': 'Ajouter {name}',
  'platform.picker.listed': 'Sur la liste',
  'platform.picker.listed.name': '{name} est sur la liste',
  'platform.picker.remove': 'Retirer',
  'platform.picker.remove.name': 'Retirer {name}',
  'platform.picker.undo': 'Annuler',
  'platform.picker.undo.name': 'Annuler la modification de {name}',
  'platform.picker.said.added': '{name} sera ajoutée à l’enregistrement.',
  'platform.picker.said.removed': '{name} sera retirée à l’enregistrement.',
  'platform.picker.said.undone': 'La modification de {name} a été annulée.',
  'platform.resource.history': 'l’historique',
  'platform.resource.apps': 'les applications',
  'platform.resource.reviews': 'les demandes de portée',
  'platform.resource.reference': 'la référence de l’API',
  'platform.history.title': 'Historique',
  'platform.history.utc': 'Du plus récent au plus ancien. Heures en UTC.',
  'platform.history.empty': 'Aucune modification n’a été consignée pour ce module.',
  'platform.history.more': 'Afficher les modifications plus anciennes',
  'platform.history.stateChanged': 'Passé de {from} à {to}',
  'platform.history.reasonChanged': 'Motif modifié ({state})',
  'platform.history.state.none': 'non défini',
  'platform.history.reason': 'Motif : {reason}',
  'platform.history.actor.unknown': 'Personne non consignée',
  'platform.history.added.one': '1 boutique ajoutée',
  'platform.history.added.many': '{count} boutiques ajoutées',
  'platform.history.removed.one': '1 boutique retirée',
  'platform.history.removed.many': '{count} boutiques retirées',
  'platform.search.title': 'Résultats de recherche',
  'platform.search.for': 'Pour « {query} »',
  'platform.search.prompt':
    'Utilisez la barre de recherche pour trouver un module ou une boutique.',
  'platform.search.none': 'Rien ne correspond à « {query} ».',
  'platform.search.allStores': 'Voir toutes les boutiques correspondantes',
  'platform.modules.state.neverReleased': 'Désactivé, jamais diffusé',
  'platform.module.neverReleased':
    'Personne n’a encore diffusé ce module. Aucun motif n’est nécessaire.',
  'platform.module.conflict.title': 'Quelqu’un d’autre a modifié ce module',
  'platform.module.conflict.body':
    'Vos modifications n’ont pas été enregistrées et sont toujours sur cette page. Chargez l’état actuel pour voir les siennes ; vos modifications seront abandonnées.',
  'platform.module.conflict.load': 'Charger l’état actuel',
  'platform.picker.missing': 'Ajoutez au moins une boutique, ou choisissez Désactivé.',
  'platform.apps.empty': 'Aucune application n’est enregistrée sur cette plateforme.',
  'platform.apps.singular': 'application',
  'platform.apps.plural': 'applications',
  'platform.apps.noScopes': 'Aucune portée',
  'platform.apps.resume': 'La laisser fonctionner de nouveau',
  'platform.apps.suspend': 'Suspendre',
  'platform.apps.suspend.title': 'Suspendre {name}',
  'platform.apps.suspend.body.one':
    'L’application s’arrête sur la seule boutique qui l’utilise, dès sa prochaine requête. Les marchands voient le motif dans leurs paramètres d’applications : rédigez-le pour eux.',
  'platform.apps.suspend.body.many':
    'L’application s’arrête sur les {count} boutiques qui l’utilisent, dès leur prochaine requête. Les marchands voient le motif dans leurs paramètres d’applications : rédigez-le pour eux.',
  'platform.apps.suspend.confirm': 'Suspendre partout',
  'scopeReview.empty.title': 'Rien en attente',
  'scopeReview.empty.body':
    'Les applications apparaissent ici lorsqu’elles demandent une portée donnant accès à des données personnelles. Tant qu’elle n’est pas approuvée, l’application ne peut pas être publiée.',
  'scopeReview.partner': '{handle} · partenaire {partner}',
  'scopeReview.asked': 'Il sera demandé aux marchands : « {sentence} »',
  'scopeReview.approve': 'Approuver',
  'scopeReview.deny': 'Refuser',
  'explorer.warning':
    'Les requêtes sont envoyées avec votre propre session : vous voyez exactement ce que vos autorisations permettent, refus compris. Tout ce que vous modifiez ici l’est réellement.',
  'explorer.area.all': 'Tous les domaines',
  'explorer.truncated': '{shown} sur {total} affichées. Affinez par domaine.',
  'explorer.needs': 'Nécessite {permission}',
  'explorer.send': 'Envoyer',
  'explorer.placeholder': 'Le chemin contient encore un élément à remplacer.',
  'explorer.response': 'Réponse',
  'explorer.refused.method': 'L’explorateur n’envoie pas de requête {method}.',
  'explorer.refused.path': 'Le chemin doit être un chemin de cette API et commencer par /.',
  'cms.conflict.title': 'Quelqu’un d’autre a modifié cet élément avant vous',
  'cms.conflict.body': 'Votre saisie est toujours là. Copiez ce dont vous avez besoin, puis rechargez pour voir la version actuelle.',
  'cms.title.required': 'Saisissez un titre.',
  'cms.body.required': 'Ajoutez du contenu avant de rendre cet élément visible.',
  'cms.schedule.set': 'Définir la date de visibilité',
  'cms.schedule.edit': 'Modifier la date de visibilité',
  'cms.schedule.remove': 'Supprimer la date',
  'cms.schedule.accept': 'Définir la date',
  'cms.schedule.field': 'Visible à partir du',
  'cms.schedule.until': 'Visible à partir du {date}',
  'cms.schedule.asOf': 'Depuis le {date}',
  'cms.schedule.zone': 'Fuseau horaire de la boutique : {zone}',
  'cms.schedule.invalid': 'Saisissez une date et une heure.',
  'cms.schedule.past': 'Choisissez une heure à venir, ou sélectionnez Visible pour publier maintenant.',
  'articles.visibility.visible': 'Visible',
  'articles.visibility.hidden': 'Masqué',
  'cms.visibility.scheduled': 'Programmé',
  'cms.listing.edit': 'Modifier',
  'cms.listing.done': 'Fermer',
  'cms.listing.empty': 'Ajoutez un titre et du contenu pour voir l’aperçu dans un résultat de recherche.',
  'cms.listing.noDescription': 'Pas encore de description. Les moteurs de recherche en choisiront une.',
  'cms.listing.count': '{length} caractères sur {max}',
  'cms.listing.longTitle': 'Les moteurs de recherche peuvent couper un titre de plus de {max} caractères.',
  'cms.listing.longDescription': 'Les moteurs de recherche peuvent couper une description de plus de {max} caractères.',
  'cms.redirect.one': 'Rediriger {from} vers la nouvelle adresse',
  'cms.redirect.posts': 'Rediriger les articles sous {from} vers leurs nouvelles adresses',
  'cms.redirect.always': '{from} redirigera vers la nouvelle adresse : les liens existants continueront de fonctionner.',
  'cms.tags.label': 'Mots-clés',
  'cms.tags.one': 'Mot-clé',
  'cms.tags.help': 'Appuyez sur Entrée pour ajouter un mot-clé.',
  'cms.tags.used': 'Déjà utilisés dans cette boutique',
  'cms.tags.all': 'Tout afficher',
  'cms.tags.fewer': 'Afficher moins',
  'cms.tags.tooLong': 'Un mot-clé ne peut pas dépasser {max} caractères.',
  'cms.tags.tooMany': 'Un article ne peut pas avoir plus de {max} mots-clés.',
  'cms.image.title': 'Image',
  'cms.image.add': 'Ajouter une image',
  'cms.image.change': 'Changer',
  'cms.image.remove': 'Retirer',
  'cms.image.alt': 'Texte alternatif',
  'cms.image.alt.help': 'Décrivez l’image pour les personnes qui ne peuvent pas la voir.',
  'cms.organization': 'Organisation',
  'cms.author.label': 'Auteur',
  'cms.author.none': 'Aucun auteur',
  'cms.blog.label': 'Blog',
  'cms.blog.create': 'Créer un blog',
  'cms.blog.createAction': 'Créer le blog',
  'cms.blog.current': 'Blog actuel',
  'cms.blog.first': 'Le premier blog de la boutique',
  'cms.excerpt.add': 'Ajouter un extrait',
  'cms.excerpt.help': 'Un court résumé, affiché sur la page du blog et la page d’accueil.',
  'cms.template.label': 'Modèle de thème',
  'cms.template.default': 'Par défaut',
  'cms.template.none': 'Le thème actif n’a pas d’autre modèle pour cet élément.',
  'cms.template.missing': '{name} (absent du thème actif)',
  'cms.post.delete': 'Supprimer l’article',
  'cms.post.delete.title': 'Supprimer « {title} » ?',
  'cms.post.delete.body': 'Les lecteurs ne pourront plus ouvrir cet article. Cette action est irréversible ici.',
  'cms.page.delete': 'Supprimer la page',
  'cms.page.delete.title': 'Supprimer « {title} » ?',
  'cms.page.delete.body': 'Les visiteurs ne pourront plus ouvrir cette page. Cette action est irréversible ici.',
  'cms.delete.confirm': 'Supprimer',
  'cms.delete.menuItem': 'Un élément de menu mène ici ({menus}). Il reste dans le menu et ne mènera nulle part tant que vous ne l’aurez pas modifié ou supprimé.',
  'cms.delete.menuItems': '{count} éléments de menu mènent ici ({menus}). Ils restent dans les menus et ne mèneront nulle part tant que vous ne les aurez pas modifiés ou supprimés.',
  'cms.delete.menuItems.unknown': 'Si un élément de menu mène ici, il reste dans le menu et ne mènera nulle part tant que vous ne l’aurez pas modifié ou supprimé.',
  'cms.delete.failed': 'La suppression n’a pas eu lieu',
  'cms.blogs.add': 'Ajouter un blog',
  'cms.blogs.delete': 'Supprimer le blog',
  'cms.blogs.delete.title': 'Supprimer « {title} » ?',
  'cms.blogs.delete.body': 'Seul un blog sans article peut être supprimé. Cette action est irréversible ici.',
  'cms.blogs.move': 'Déplacer ses articles vers',
  'cms.blogs.move.choose': 'Choisissez un blog',
  'cms.blogs.move.help': 'Les articles sont d’abord déplacés, puis ce blog est supprimé.',
  'cms.comments.label': 'Commentaires',
  'cms.comments.disabled': 'Commentaires désactivés',
  'cms.comments.moderated': 'Commentaires autorisés, après modération',
  'cms.comments.open': 'Commentaires autorisés et publiés automatiquement',
  'cms.column.image': 'Image',
  'cms.column.updated': 'Mis à jour',
  'cms.bulk.visible': 'Rendre visible',
  'cms.bulk.hidden': 'Masquer',
  'cms.bulk.addTags': 'Ajouter des mots-clés',
  'cms.bulk.removeTags': 'Retirer des mots-clés',
  'cms.bulk.delete': 'Supprimer',
  'cms.bulk.delete.title': 'Supprimer les éléments sélectionnés ({count}) ?',
  'cms.bulk.delete.body': 'Ils ne seront plus accessibles. Cette action est irréversible ici.',
  'cms.bulk.apply': 'Appliquer',
  'cms.bulk.done': 'Modifications effectuées : {done}.',
  'cms.bulk.partial': 'Modifications effectuées : {done}. Sans changement : {failed}.',
  'page.versions.note':
    'La restauration ne rétablit que le titre et le contenu : l’adresse web de la page ne change pas et sa visibilité reste « {visibility} ». La version que vous quittez est conservée, vous pourrez donc y revenir.',

  // Contenu — aperçu, versions des articles, consultation seule
  'cms.preview': 'Aperçu',
  'cms.preview.saved': 'Aperçu de la version enregistrée',
  // Ce que lit une personne sans droit de publication devant un contenu public.
  'content.live.live':
    'Ce contenu est en ligne : seule une personne autorisée à publier peut le modifier ou le supprimer. Vous pouvez le dupliquer et modifier la copie.',
  'content.live.scheduled':
    'Ce contenu sera mis en ligne automatiquement : seule une personne autorisée à publier peut le modifier ou le supprimer.',
  'content.live.always':
    'Ce contenu est en ligne dès son enregistrement : seule une personne autorisée à publier peut le modifier.',
  'content.live.file':
    'Ce fichier est affiché sur votre site : seule une personne autorisée à publier peut le modifier ou le supprimer.',
  'files.delete.kept':
    'Fichiers qui seront conservés : {count}',
  'cms.readOnly.title': 'Vous pouvez consulter ce contenu, mais pas le modifier',
  'cms.readOnly.body':
    'Demandez à la personne qui gère les rôles de cette boutique l’autorisation de modifier le contenu.',
  'article.versions.note':
    'La restauration ne rétablit que le titre, le contenu et l’extrait. L’article conserve son adresse web, sa visibilité et sa date. La version que vous quittez est conservée, vous pourrez donc y revenir.',
  'richtext.image.spacing': 'Espacement en pixels',
  'richtext.image.spacing.help': 'Espace vide laissé de chaque côté de l’image.',
  'richtext.image.spacing.invalid': 'Saisissez un nombre entier jusqu’à {max}.',
  'richtext.image.align': 'Alignement',
  'richtext.image.align.none': 'Dans le texte',
  'richtext.image.align.left': 'À gauche',
  'richtext.image.align.center': 'Au centre',
  'richtext.image.align.right': 'À droite',
  'richtext.image.wrap': 'Habiller l’image avec le texte',
  'richtext.image.wrap.help': 'Choisissez d’abord un alignement à gauche ou à droite.',

  // Contenu — un enregistrement ou une lecture sans réponse exploitable
  'cms.tryAgain': 'Réessayer',
  'cms.signIn': 'Se reconnecter (nouvel onglet)',
  'cms.outOfDate.title': 'Enregistré, mais le reste de cet écran n’est peut-être pas à jour',
  'cms.save.unreachable':
    'Le serveur est injoignable : l’enregistrement n’a peut-être pas eu lieu. Tout ce que vous avez saisi est encore là.',
  'cms.create.notKnown':
    'Le serveur n’a pas répondu : on ne sait pas si la création a eu lieu. Regardez la liste dans un autre onglet avant de réessayer, sinon il pourrait y en avoir deux. Tout ce que vous avez saisi est encore là.',
  'cms.save.unreadable':
    'La réponse du serveur est illisible. Vous avez peut-être été déconnecté. Tout ce que vous avez saisi est encore là.',
  'cms.save.signedOut': 'Votre session a expiré. Reconnectez-vous, puis revenez à cet onglet. Tout ce que vous avez saisi est encore là.',
  'cms.save.otherStore':
    'Vous êtes maintenant connecté à une autre boutique : rien n’a été créé. Rouvrez cette boutique, puis réessayez. Tout ce que vous avez saisi est encore là.',
  'cms.save.serverError': 'Une erreur s’est produite sur le serveur. Tout ce que vous avez saisi est encore là.',
  'error.otherStore':
    'Cette page est ouverte sur {store}, mais une autre boutique est maintenant ouverte dans ce navigateur. Rien n’a été fait. Copiez ce que vous avez saisi, puis rechargez la page pour revenir à {store}.',
  'notFound.title': 'Cette page n’existe pas',
  'notFound.body': 'L’adresse est peut-être mal saisie, ou elle mène à quelque chose que vous ne pouvez pas ouvrir.',
  'notFound.home': 'Aller à vos boutiques',
  'error.busy': 'Le serveur est occupé. Patientez {seconds} s, puis réessayez.',
  'error.rateLimited': 'Trop de requêtes en peu de temps. Patientez {seconds} s, puis réessayez.',

  // --- settings and content types: words that used to arrive in English ---
  'field.required': '{label} (obligatoire)',
  'createForm.cancel': 'Annuler',
  'createForm.metaobject-definition.submit': 'Enregistrer la définition',
  'createForm.metaobject-definition.name': 'Nom',
  'createForm.metaobject-definition.name.example': 'Auteur',
  'createForm.metaobject-definition.type': 'Type',
  'createForm.metaobject-definition.type.example': 'auteur',
  'createForm.metaobject-definition.type.help': 'Lettres minuscules, chiffres et tirets bas. Il ne pourra plus changer : les entrées sont enregistrées sous ce type.',
  'createForm.metaobject-definition.firstFieldName': 'Premier champ',
  'createForm.metaobject-definition.firstFieldName.example': 'Nom complet',
  'createForm.metaobject-definition.firstFieldName.help': 'Une définition doit avoir au moins un champ. Ajoutez les autres après l’enregistrement.',
  'metaobject.entry.create': 'Créer l’entrée',
  'metaobject.entry.publish': 'Publier',
  'metaobject.entry.unpublish': 'Dépublier',
  'page.seo.count': '{used} caractères sur {max} environ',
  'page.seo.noDescription': 'Aucune description. Les moteurs de recherche en choisiront une.',
  'settings.customData.lead': 'Les métaobjets sont des types de contenu que vous définissez vous-même : un auteur, une recette, un événement.',
  'settings.customData.none': 'Aucun type de contenu n’est encore défini.',
  'settings.customData.one': '1 type de contenu est défini.',
  'settings.customData.many': '{count} types de contenu sont définis.',
  'settings.customData.manage': 'Gérer les types de contenu',
  'domains.own': 'L’adresse propre à cette boutique. Elle fonctionne toujours et ne peut pas être supprimée.',
  'domains.own.redirects': 'L’adresse propre à cette boutique. Elle fonctionne toujours, ne peut pas être supprimée et redirige désormais vers {host}.',
  'settings.general.readOnly': 'Votre accès permet de voir ces informations, mais pas de les modifier.',
  'policy.refund.title': 'Politique de remboursement',
  'policy.refund.purpose': 'Quand vous acceptez les retours, de combien de temps dispose un client et qui paie les frais d’envoi.',
  'policy.privacy.title': 'Politique de confidentialité',
  'policy.privacy.purpose': 'Ce que vous recueillez sur les personnes, pourquoi, et ce que vous en faites.',
  'policy.terms_of_service.title': 'Conditions d’utilisation',
  'policy.terms_of_service.purpose': 'L’accord qu’une personne accepte en utilisant votre boutique.',
  'policy.shipping.title': 'Politique d’expédition',
  'policy.shipping.purpose': 'Où vous expédiez, en combien de temps et à quel prix.',
  'policy.subscription.title': 'Politique d’abonnement',
  'policy.subscription.purpose': 'Comment une commande récurrente se renouvelle et comment un client y met fin.',
  'policy.contact.title': 'Coordonnées',
  'policy.contact.purpose': 'Comment joindre une personne de votre boutique.',
  'settings.group.store-defaults': 'Valeurs par défaut de la boutique',
  'settings.group.inventory': 'Stock',
  'settings.group.request-numbering': 'Numérotation des demandes',
  'settings.group.marketing': 'Marketing',
  'settings.field.defaultWeightUnit.label': 'Unité de poids par défaut',
  'settings.field.defaultWeightUnit.help': 'Appliquée aux nouveaux produits qui n’en précisent pas.',
  'settings.field.defaultWeightUnit.kg': 'Kilogramme (kg)',
  'settings.field.defaultWeightUnit.lb': 'Livre (lb)',
  'settings.field.continueSellingWhenOutOfStock.label': 'Continuer à vendre en rupture de stock',
  'settings.field.allowNegativeStock.label': 'Autoriser un stock négatif',
  'settings.field.allowNegativeStock.help': 'Enregistrer une vente supérieure au stock disponible donne un niveau négatif plutôt qu’une erreur. Un stock négatif révèle un mouvement non enregistré.',
  'settings.field.requestPrefix.label': 'Préfixe des numéros de demande',
  'settings.field.requestPrefix.help': 'Visible par les acheteurs, par exemple RFQ-1001.',
  'settings.field.quoteValidityDays.label': 'Validité des devis (jours)',
  'settings.field.quoteValidityDays.help': 'Durée pendant laquelle un devis peut être accepté. Un devis sans limite est une liste de prix.',
  'settings.field.defaultMarketingConsent.label': 'Consentement marketing par e-mail par défaut',
  'settings.field.defaultMarketingConsent.help': 'Appliqué aux clients créés par le personnel. Les inscriptions sur la boutique en ligne demandent toujours explicitement.',
  'settings.field.defaultMarketingConsent.unknown': 'Non demandé',
  'settings.field.defaultMarketingConsent.pending': 'En attente de confirmation',
  'settings.field.requireDoubleOptIn.label': 'Exiger une confirmation d’inscription',
  'settings.field.requireDoubleOptIn.help': 'Envoyer un e-mail de confirmation avant de considérer une inscription comme un consentement.',
  'settings.group.tax': 'Taxes',
  'settings.field.taxMode.label': 'Calcul des taxes',
  'settings.field.taxMode.help': 'Comment cette boutique calcule les taxes. « Sans objet » veut dire que vous avez décidé qu’elle n’en doit aucune.',
  'settings.field.taxMode.none': 'Sans objet : cette boutique ne doit aucune taxe',
  'settings.field.taxMode.provider': 'Calculées par un prestataire de taxes',
  'kit.link.newTab': '(s’ouvre dans un nouvel onglet)',

  // --- permissions, built-in roles and refusals, by the key the API answers with ---
  'permission.store.themes.read': 'Voir les thèmes',
  'permission.store.themes.manage': 'Gérer les thèmes',
  'permission.store.messages.read': 'Lire les messages de contact',
  'permission.store.messages.manage': 'Supprimer les messages et exporter les abonnés',
  'permission.store.preferences.manage': 'Gérer les préférences de la boutique en ligne',
  'permission.store.redirects.manage': 'Gérer les redirections d’URL',
  'permission.store.domains.manage': 'Gérer les domaines',
  'permission.store.read': 'Ouvrir l’administration de la boutique',
  'permission.store.settings.read': 'Voir les paramètres de la boutique',
  'permission.store.settings.manage': 'Modifier les paramètres de la boutique',
  'permission.store.activity.read': 'Voir le journal d’activité',
  'permission.analytics.read': 'Voir les rapports et les tableaux de bord',
  'permission.store.webhooks.manage': 'Gérer les adresses de webhook',
  'permission.organization.read': 'Voir l’organisation',
  'permission.organization.users.read': 'Voir les utilisateurs',
  'permission.organization.users.manage': 'Gérer les utilisateurs',
  'permission.organization.entities.manage': 'Gérer les entités juridiques',
  'permission.stores.read': 'Voir les boutiques',
  'permission.stores.create': 'Créer des boutiques',
  'permission.organization.manage': 'Gérer l’organisation',
  'permission.organization.roles.manage': 'Gérer les rôles',
  'permission.organization.security.manage': 'Gérer la politique de sécurité',
  'permission.stores.close': 'Suspendre et fermer des boutiques',
  'permission.stores.transfer': 'Transférer des boutiques',
  'permission.store.staff.manage': 'Gérer l’équipe de cette boutique',
  'permission.store.partners.manage': 'Gérer l’accès des partenaires',
  'permission.customers.read': 'Voir les clients',
  'permission.customers.manage': 'Gérer les clients',
  'permission.customers.pii.read': 'Voir les données personnelles',
  'permission.customers.export': 'Exporter les clients',
  'permission.giftCards.read': 'Voir les cartes-cadeaux',
  'permission.giftCards.manage': 'Gérer les cartes-cadeaux',
  'permission.payments.read': 'Voir les paiements',
  'permission.payments.write': 'Gérer les paiements',
  'permission.orders.refund': 'Rembourser un acheteur',
  'permission.finance.credits.manage': 'Accorder des avoirs et approuver des remboursements',
  'permission.catalog.read': 'Voir les produits',
  'permission.catalog.write': 'Gérer les produits',
  'permission.catalog.publish': 'Publier des produits',
  'permission.discounts.read': 'Voir les réductions',
  'permission.discounts.manage': 'Gérer les réductions',
  'permission.content.read': 'Voir le contenu',
  'permission.content.manage': 'Gérer le contenu',
  'permission.content.publish': 'Publier du contenu',
  'permission.content.definitions.manage': 'Gérer les types de contenu',
  'permission.checkout.read': 'Voir le paiement en ligne',
  'permission.checkout.write': 'Gérer le paiement en ligne',
  'permission.inventory.read': 'Voir le stock',
  'permission.inventory.adjust': 'Ajuster le stock',
  'permission.inventory.manage': 'Gérer le stock',
  'permission.delivery.read': 'Voir la livraison',
  'permission.delivery.write': 'Gérer la livraison',
  'permission.files.read': 'Voir les fichiers',
  'permission.files.write': 'Gérer les fichiers',
  'permission.orders.read': 'Voir les demandes',
  'permission.orders.manage': 'Gérer les demandes',
  'permission.orders.quote': 'Envoyer des devis',
  'permission.orders.edit': 'Modifier une demande passée',
  'permission.orders.cancel': 'Annuler une demande',
  'permission.orders.fulfill': 'Exécuter une demande',
  'permission.store.apps.manage': 'Installer et retirer des applications',
  'permission.apps.read': 'Voir les applications installées',
  'permission.apps.manage': 'Ajouter, configurer et retirer des applications',
  'permission.store.billing.approve': 'Approuver les frais d’applications',
  'permission.store.billing.read': 'Voir les frais d’applications',
  'role.system.organization-owner': 'Propriétaire de l’organisation',
  'role.system.store-administrator': 'Administrateur de la boutique',
  'role.system.staff': 'Équipe',
  'organization.roles.hidden.one': 'Ce rôle a aussi 1 permission pour une fonction désactivée. Elle est conservée à l’enregistrement.',
  'organization.roles.hidden.many': 'Ce rôle a aussi {count} permissions pour des fonctions désactivées. Elles sont conservées à l’enregistrement.',
  'organization.roles.error.nameRequired': 'Donnez au rôle un nom que tout le monde reconnaîtra.',
  'organization.roles.error.nameTooLong': 'Ce nom est trop long. Utilisez 255 caractères au maximum.',
  'organization.roles.error.nameTaken': 'Un rôle de cette organisation porte déjà ce nom.',
  'organization.roles.error.gone': 'Ce rôle n’existe plus. Rechargez la page.',
  'organization.roles.error.builtIn': 'Les rôles intégrés ne peuvent être ni modifiés ni supprimés.',
  'organization.roles.error.inUse': 'Ce rôle est encore attribué ({count}). Donnez d’abord un autre rôle à ces personnes.',
  'organization.roles.error.empty': 'Choisissez au moins une chose que ce rôle permet de faire.',
  'organization.roles.error.cannotGrant': 'Ce choix contient une permission que cette organisation ne peut pas donner. Rechargez la page.',
  'organization.roles.error.notYours': 'Vous n’avez pas vous-même la permission « {permission} » : vous ne pouvez pas la donner.',
  'partnerAccess.status.active': 'Actif',
  'partnerAccess.status.revoked': 'Retiré',
  'domains.error.empty': 'Saisissez un domaine.',
  'domains.error.too-long': 'Un domaine ne peut pas dépasser 253 caractères.',
  'domains.error.not-a-hostname': 'Cela ne ressemble pas à un domaine.',
  'domains.error.single-label': 'Saisissez un domaine complet, comme boutique.exemple.com.',
  'domains.error.ip-address': 'Saisissez un nom de domaine plutôt qu’une adresse IP.',
  'domains.error.reserved': 'Ce domaine est réservé et ne peut pas être connecté.',
  'domains.error.platform-owned': 'Ce domaine appartient à la plateforme et ne peut pas être connecté.',
  'domains.error.elsewhere': 'Ce domaine est déjà connecté et vérifié ailleurs.',
  'domains.error.here': 'Ce domaine est déjà connecté à cette boutique.',
  'domains.error.notSetUp':
    'La connexion d’un domaine n’est pas encore configurée sur cette plateforme. Adressez-vous aux personnes qui la gèrent.',
  'domains.error.gone': 'Ce domaine n’est plus connecté à cette boutique. Rechargez la page.',
  'domains.error.notVerified': 'Un domaine doit être vérifié avant de devenir le domaine principal.',
  'domains.check.unreadable': 'Nous n’avons pas encore pu lire le DNS de ce domaine. Les nouveaux enregistrements peuvent mettre du temps à apparaître.',
  'domains.check.ownership': 'Ajoutez un enregistrement TXT à {name} avec la valeur affichée ici, puis vérifiez à nouveau.',
  'domains.check.traffic': 'Propriété confirmée. Le trafic ne nous parvient pas encore : faites pointer {name} vers {value} avec un enregistrement de type {type}.',
  'domains.check.connected': 'Ce domaine est connecté.',
  'content.error.titleRequired': 'Saisissez un titre.',
  'content.error.nameRequired': 'Saisissez un nom.',
  'content.error.handleRequired': 'Saisissez un identifiant.',
  'content.error.handleReserved': 'La boutique en ligne utilise déjà « {handle} ». Choisissez un autre identifiant.',
  'content.error.alreadyVisible': 'Cette page est déjà visible : il n’y a plus rien à programmer.',
  'content.error.pastDate': 'Ce moment est déjà passé. Choisissez une date à venir, ou rendez la page visible maintenant.',
  'content.error.noComments': 'Choisissez au moins un commentaire.',
  'content.error.typeKey': 'Le type ne peut contenir que des lettres minuscules, des chiffres et des tirets bas, et commence par une lettre.',
  'content.error.typeTaken': 'Cette boutique a déjà un type de contenu « {type} ».',
  'content.error.noFields': 'Ajoutez au moins un champ.',
  'content.error.fieldKey': 'La clé de champ « {key} » ne peut contenir que des lettres minuscules, des chiffres et des tirets bas, et commence par une lettre.',
  'content.error.fieldRepeated': 'Deux champs ont la clé « {key} ». Modifiez l’une des deux.',
  'content.error.displayName': 'Choisissez l’un des champs de ce type comme nom de ses entrées.',
  'content.error.fieldInUse': '« {field} » ne peut pas être supprimé : ce type a encore des entrées ({count}).',
  'content.error.fieldTypeInUse': 'Le format de « {field} » ne peut pas changer : ce type a encore des entrées ({count}).',
  'content.error.fieldRequiredLate': '« {field} » ne peut pas encore être obligatoire : des entrées existent sans ce champ ({count}). Ajoutez-le comme facultatif, remplissez-le, puis rendez-le obligatoire.',
  'content.error.valueRequired': 'Remplissez « {field} ».',
  'content.error.wholeNumber': '« {field} » doit être un nombre entier.',
  'content.error.number': '« {field} » doit être un nombre.',
  'content.error.yesNo': '« {field} » doit être oui ou non.',
  'content.error.date': '« {field} » doit être une date valide.',
  'content.error.url': '« {field} » doit être une adresse web complète, commençant par https://.',
  'content.error.text': '« {field} » doit être du texte.',
  'content.error.oneLine': '« {field} » doit tenir sur une seule ligne.',
  'store.error.nameRequired': 'Une boutique a besoin d’un nom. L’équipe et les clients le voient.',
  'store.error.nameTooLong': 'Ce nom est trop long. Utilisez 255 caractères au maximum.',
  'store.error.email': '« {value} » n’est pas une adresse e-mail. Les clients répondent à celle-ci.',
  'store.error.timeZone': 'Choisissez un fuseau horaire dans la liste.',
  'store.error.language': 'Choisissez des langues dans la liste.',
  'store.error.currency': 'Choisissez une devise dans la liste.',
  'store.error.country': 'Choisissez le pays de cette adresse.',
  'identity.error.email': 'Saisissez une adresse e-mail valide.',
  'identity.error.emailTaken': 'Cette adresse e-mail a déjà un compte. Connectez-vous plutôt.',
  'identity.error.password': 'Utilisez au moins {min} caractères, sans mot de passe courant ni votre adresse e-mail.',
  'identity.error.handle': 'Une adresse de boutique contient de 3 à 63 lettres minuscules, chiffres et tirets, sans tiret au début ni à la fin.',
  'identity.error.handleTaken': 'Cette adresse de boutique n’est pas disponible. Essayez-en une autre.',
  'identity.error.noSuchStore': 'Aucune boutique à cette adresse. Vérifiez-la avec le marchand, puis réessayez.',
  'identity.error.storeAddress': 'Saisissez l’adresse de boutique que le marchand vous a donnée.',
  'identity.error.companyName': 'Donnez un nom à l’entreprise. Il figure sur les factures.',
  'identity.error.companyNameTooLong': 'Ce nom d’entreprise est trop long. Raccourcissez-le, puis réessayez.',
  'identity.error.companyCountry': 'Choisissez le pays où l’entreprise est enregistrée.',
  'identity.error.value': 'Cette valeur n’est pas acceptée. Vérifiez-la, puis réessayez.',
  'error.code.notFound': 'Cet élément n’existe plus. Rechargez la page.',
  'error.code.conflict': 'Cela entre en conflit avec un élément qui existe déjà ou qui vient de changer. Rechargez la page, puis réessayez.',
  'error.code.unauthenticated': 'Vous êtes déconnecté. Connectez-vous, puis réessayez.',
  'error.code.forbidden': 'Vous n’êtes pas autorisé à faire cela.',
  'error.code.internal': 'Un problème est survenu de notre côté. Réessayez dans un instant.',

  // --- refusals of the blog-only screens, and disconnecting a domain ---
  'seo.error.title': 'Ce titre pour les moteurs de recherche est trop long. Utilisez {max} caractères au maximum.',
  'seo.error.description': 'Cette description pour les moteurs de recherche est trop longue. Utilisez {max} caractères au maximum.',
  'seo.error.canonical': 'L’adresse canonique doit être complète et commencer par https:// ou http://.',
  'security.error.alreadyOn': 'La double authentification est déjà activée.',
  'security.error.notOn': 'La double authentification n’est pas activée.',
  'security.error.setupExpired': 'Cette configuration a expiré. Recommencez.',
  'security.error.code': 'Ce code n’est pas le bon. Vérifiez votre application d’authentification, puis réessayez.',
  'security.error.password': 'Ce mot de passe n’est pas le bon.',
  'auth.error.noStoreAccess': 'Vous n’avez pas ou plus accès à cette boutique.',
  'error.listQuery': 'Cette liste ne peut pas être triée ni filtrée par « {field} ». Effacez les filtres, puis réessayez.',
  'content.error.noAddress': 'Cette boutique n’a pas encore d’adresse en ligne : il n’y a rien à prévisualiser.',
  'files.error.none': 'Choisissez au moins un fichier.',
  'files.error.unreadable': 'Ce fichier n’a pas pu être lu.',
  'themes.error.noRollback': 'Ce thème n’a été publié qu’une fois : il n’y a pas de version antérieure à rétablir.',
  'themes.error.restore': 'Cette version antérieure ne peut plus être rétablie.',
  'themes.error.templateName': 'Donnez au modèle un nom contenant des lettres ou des chiffres.',
  'themes.error.templateBase': 'Un modèle ne peut s’appuyer que sur un modèle du même type.',
  'themes.error.templateIsCode': 'Ce modèle est du code. Modifiez-le comme un fichier du thème.',
  'themes.error.setting.yesNo': '« {setting} » attend oui ou non.',
  'themes.error.setting.number': '« {setting} » attend un nombre.',
  'themes.error.setting.range': '« {setting} » doit être compris entre {min} et {max}.',
  'themes.error.setting.step': '« {setting} » avance par pas de {step}.',
  'themes.error.setting.option': 'Choisissez l’une des options de « {setting} ».',
  'themes.error.setting.url': '« {setting} » attend une adresse web, une adresse e-mail ou un numéro de téléphone.',
  'themes.error.setting.color': '« {setting} » attend une couleur.',
  'themes.error.setting.list': '« {setting} » attend une liste.',
  'themes.error.setting.listMax': '« {setting} » accepte {max} éléments au maximum.',
  'error.csvColumns': 'La première ligne de ce fichier annonce bien plus de colonnes que les autres lignes n’en contiennent.',
  'themes.error.busy': 'Le thème n’a pas pu être vérifié pour l’instant. Réessayez dans un moment.',
  'themes.error.install.none': 'Choisissez le fichier ZIP d’un thème.',
  'themes.error.install.too-large': 'Ce thème est trop volumineux une fois décompressé. Il peut contenir 100 Mo et 5 000 fichiers, d’au plus 20 Mo chacun. Réduisez ses images, puis réessayez.',
  'themes.error.install.unreadable': 'Ce fichier ZIP n’a pas pu être ouvert. Téléchargez-le à nouveau, puis réessayez.',
  'themes.error.install.not-a-theme': 'Ce fichier n’est pas un thème utilisable ici (problèmes : {count}).',
  'themes.error.install.will-not-run': 'Ce thème ne fonctionnerait pas correctement ici : il n’a pas été ajouté (problèmes : {count}).',
  'domains.disconnect.title': 'Déconnecter {host} ?',
  'domains.disconnect.primary': 'Les visiteurs qui utilisent cette adresse n’atteindront plus votre boutique. Elle restera accessible à l’adresse {address}.',
  'domains.disconnect.verified': 'Les visiteurs qui utilisent cette adresse n’atteindront plus votre boutique. Ses autres adresses continuent de fonctionner.',
  'domains.disconnect.pending': 'Cette adresse ne mène pas encore à votre boutique : rien ne change pour les visiteurs.',
  'domains.disconnect.again': 'Pour la reconnecter, vous devrez ajouter un nouvel enregistrement DNS.',

  // --- why a password is refused ---
  'password.error.tooShort': 'Votre mot de passe doit compter au moins {min} caractères.',
  'password.error.tooLong': 'Votre mot de passe peut compter {max} caractères au maximum.',
  'password.error.common':
    'C’est l’un des mots de passe les plus utilisés, donc l’un des premiers essayés. Choisissez-en un autre : quelques mots à la suite conviennent bien.',
  'password.error.email': 'Votre mot de passe ne peut pas contenir votre adresse e-mail.',

  // --- partner screens ---
  'partner.list.person': 'personne',
  'partner.list.person.plural': 'personnes',
  'partner.list.partner': 'partenaire',
  'partner.list.partner.plural': 'partenaires',
  'partner.list.store': 'boutique',
  'partner.list.store.plural': 'boutiques',
  'partner.settings.organization': 'Organisation',
  'partner.settings.seat': 'Votre rôle ici : {role}',
  'partner.settings.people': 'Équipe',
  'partner.settings.team': 'Voir qui travaille ici et ce que chacun peut ouvrir',
  'partner.settings.ownerOnly': 'Seul un propriétaire peut modifier qui travaille ici.',
  'partner.settings.api': 'Accès à l’API',
  'partner.settings.api.body':
    'L’accès à l’API pour les partenaires n’est pas encore disponible. Il apparaîtra ici dès qu’il le sera.',
  'partner.picker.none': 'Vous ne travaillez pas encore chez un partenaire',
  'partner.picker.none.body':
    'Un compte partenaire sert à créer ou à gérer des boutiques qui appartiennent à d’autres personnes. Vous n’en avez pas besoin pour gérer la vôtre.',
  'partner.picker.create': 'Créer un compte partenaire',
  'partner.picker.create.action': 'Créer',
  'partner.picker.role.owner': 'Ce compte est à vous',
  'partner.picker.role.admin': 'Vous êtes administrateur',
  'partner.picker.role.member': 'Vous êtes membre',
  'partner.overview.next': 'Et maintenant ?',
  'partner.overview.asked.full': '{store} : vous avez demandé un accès complet',
  'partner.overview.asked.limited': '{store} : vous avez demandé un accès limité',
  'partnerStores.gone': 'Cette boutique n’existe plus',
  'partnerStores.requestSent.body':
    'Le propriétaire de la boutique décide d’accepter ou non, et de ce qu’il vous accorde. Sa réponse apparaîtra ici.',
  'partnerStores.hand.warning.body':
    'La boutique cesse d’être à vous. Vous ne pourrez continuer à y travailler que si le nouveau propriétaire vous y donne accès.',
  'partnerStores.ask.body':
    'Le propriétaire décide d’accepter ou non, et de ce qu’il vous accorde. Ne demandez que ce dont vous avez besoin.',
  'partnerStores.status.pending': 'En attente du propriétaire',
  'partnerStores.status.active': 'Actif',
  'partnerStores.status.revoked': 'Retiré',
  'partnerStores.reach.none': 'Rien pour l’instant',
  'partnerStores.reach.removed': 'Accès retiré',
  'partnerStores.reach.full': 'Toute la boutique',
  'partnerStores.reach.one': '1 autorisation',
  'partnerStores.reach.many': '{count} autorisations',
  'developer.stores.empty': 'Rien pour l’instant',
  'developer.stores.empty.dev':
    'Les boutiques que vous créez pour développer et tester apparaissent ici. Créez-en une ci-dessous.',
  'developer.stores.empty.transfer':
    'Une boutique que vous avez créée apparaît ici lorsqu’elle est prête à être remise à son propriétaire.',
  'developer.stores.empty.collaborations':
    'Les boutiques auxquelles un marchand vous a donné accès, et celles pour lesquelles vous l’avez demandé. Demandez un accès ci-dessous.',
  'partner.search.help':
    'Saisissez au moins {min} caractères. La recherche porte sur les boutiques où vous travaillez, les applications que vous publiez et les catalogues que vous proposez.',
  'partner.search.none': 'Aucun résultat pour « {term} »',
  'partner.search.none.body':
    'La recherche porte sur les noms et les adresses de vos boutiques, applications et catalogues, pas sur leur contenu.',
  'partner.search.kind.store': 'Boutique',
  'partner.search.kind.app': 'Application',
  'partner.search.kind.catalog': 'Catalogue',
  'partner.search.start': 'Saisissez votre recherche',
  'partner.search.more': 'Continuez à saisir',
  'partnerApps.secret.body':
    'C’est la seule fois où il est affiché. Si vous le perdez, enregistrez à nouveau l’application.',
  'partnerApps.asks': 'Demande : {scopes}',
  'partnerApps.asksNothing': 'Ne demande rien',
  'partner.leads.empty': 'Aucune recommandation',
  'partner.leads.empty.body':
    'Une recommandation est un marchand que vous avez présenté à la plateforme. Aucune n’est enregistrée pour cette organisation.',
  'partner.leads.empty.detail': 'Il n’est pas encore possible d’en ajouter ici.',
  'partner.leads.kinds': 'Types de recommandations reconnus',
  'partner.leads.kinds.body': 'Chaque type est rémunéré différemment.',
  'partner.leads.kind.plus': 'Forfait Entreprise',
  'partner.leads.kind.pos': 'Point de vente',
  'partner.leads.kind.b2b': 'B2B / vente en gros',
  'themes.partner.empty.detail':
    'Cette page concerne les thèmes que vous vendez. Le thème d’un marchand se gère dans sa boutique, sous Boutique en ligne.',

  // What a button in a list of people says to somebody who cannot see its row.
  'staff.actionFor': '{action} : {name}',

  // A mailed link that is the first proof of an address (domain/address-proof).
  'auth.startsAfresh.title': 'Pourquoi choisir un nouveau mot de passe',
  'auth.startsAfresh.why':
    'Quelqu’un s’est déjà inscrit avec cette adresse e-mail sans jamais la confirmer. Le compte est vide. Choisissez votre propre mot de passe : l’ancien ne fonctionnera plus.',
  'auth.confirm.password': 'Saisissez le mot de passe choisi à l’inscription. Il montre que le compte est bien le vôtre.',
  'auth.confirm.wrongPassword': 'Ce n’est pas le mot de passe de ce compte.',
  'auth.confirm.notYou':
    'Vous ne vous êtes pas inscrit ? Quelqu’un d’autre a donc utilisé votre adresse e-mail. Ne la confirmez pas. Pour utiliser cette adresse vous-même, choisissez votre propre mot de passe : le sien ne fonctionnera plus.',
  'auth.confirm.takeBack': 'Choisir mon propre mot de passe',
  'auth.choice.title': 'Ce compte contient déjà quelque chose',
  'auth.choice.why':
    'Quelqu’un s’est inscrit avec cette adresse e-mail sans jamais la confirmer. C’était peut-être vous, ou une personne qui a utilisé votre adresse. Voici ce qui s’y trouve :',
  'auth.choice.made': 'Créée le {date}',
  'auth.choice.people.none': 'Personne d’autre n’y a accès',
  'auth.choice.people.one': '1 autre personne y a accès',
  'auth.choice.people.many': '{count} autres personnes y ont accès',
  'auth.choice.question': 'Est-ce vous qui avez créé cela ?',
  'auth.choice.keep': 'C’est à moi, je le garde',
  'auth.choice.keep.help':
    'Vous continuez avec ce compte et votre nouveau mot de passe. Tous les appareils sont déconnectés et les codes en deux étapes sont désactivés : configurez-les à nouveau. L’accès des autres personnes, des partenaires et des applications est suspendu jusqu’à ce que vous l’ayez vérifié à la page suivante. Les invitations pas encore acceptées sont annulées.',
  'auth.choice.fresh': 'Ce n’est pas moi, je repars de zéro',
  'auth.choice.fresh.help':
    'Vous obtenez un nouveau compte vide avec cette adresse e-mail. Tout ce qui est indiqué ci-dessus reste dans l’ancien compte, avec les articles, les pages et les images. Vous ne pourrez plus l’ouvrir ni le récupérer ensuite.',
  'auth.choice.needed': 'Choisissez d’abord : garder le contenu de ce compte ou repartir de zéro.',
  'auth.choice.answered':
    'Vous avez déjà répondu à cette question, peut-être dans un autre onglet. Continuez avec ce que la page affiche maintenant.',

  // What a kept account still has to look through (domain/address-proof).
  'access.review.title': 'Qui d’autre a accès',
  'access.review.intro':
    'Vous avez gardé un compte dont l’adresse e-mail n’avait jamais été confirmée. Pour que personne d’autre n’entre, tous les accès ci-dessous sont suspendus. Rétablissez ceux que vous connaissez et supprimez les autres.',
  'access.review.allowAll': 'Je les connais tous, rétablir les accès',
  'access.review.allow': 'Rétablir l’accès',
  'access.review.remove': 'Supprimer l’accès',
  'access.review.kind.person': 'Personnes',
  'access.review.kind.partner': 'Partenaires',
  'access.review.kind.app': 'Applications',
  'access.review.kind.address': 'Adresses auxquelles votre boutique envoie des événements',
  'access.review.remove.title': 'Supprimer l’accès : {name}',
  'access.review.remove.person':
    'Cette personne ne pourra plus ouvrir vos boutiques. Vous pourrez l’inviter à nouveau plus tard.',
  'access.review.remove.partner': 'Ce partenaire ne pourra plus ouvrir votre boutique.',
  'access.review.remove.app':
    'L’application est désinstallée de votre boutique et son accès prend fin.',
  'access.review.remove.address': 'Votre boutique n’y enverra plus rien.',
  'access.review.done': 'Rien n’attend votre vérification.',
  'access.review.also':
    'Si une autre personne a pu travailler dans ce compte, vérifiez aussi l’e-mail de contact, les domaines et le thème de votre boutique.',
  'access.review.gone': 'Cet accès a déjà été traité.',
  'access.review.notice': 'Des accès à vos boutiques sont suspendus',
  'access.review.notice.body':
    'Des personnes, des partenaires ou des applications ne peuvent pas entrer tant que vous ne les avez pas vérifiés.',
  'access.review.open': 'Vérifier les accès',
  'partnerAccess.status.paused': 'Suspendu',
  'partnerStores.status.paused': 'Suspendu par le propriétaire',
  'auth.kept.title': 'Vous avez gardé votre compte',
  'auth.kept.body':
    'D’autres accès sont en attente. Connectez-vous avec votre nouveau mot de passe pour voir de qui il s’agit et rétablir leur accès.',
  'auth.kept.go': 'Se connecter et vérifier',
  'access.paused.title': 'Votre accès est suspendu',
  'access.paused.ask':
    'Vous ne pouvez pas ouvrir {stores} pour le moment. {email} peut rétablir votre accès.',
  'access.paused.owner':
    'Vous ne pouvez pas ouvrir {stores} pour le moment. Son propriétaire peut rétablir votre accès.',
};
