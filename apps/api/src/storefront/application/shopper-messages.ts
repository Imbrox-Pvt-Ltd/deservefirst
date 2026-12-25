/**
 * Storefront · application/shopper-messages.ts
 * The words the PLATFORM says to a shopper, in the shopper's language.
 *
 * **B66-001.** The admin has had a catalogue since Batch 18 (`packages/ui`);
 * the checkout has never had one, because the checkout is not a theme and not
 * the admin. It is rendered here — deliberately, so a merchant's theme edit can
 * never break the page that takes card details — and everything on it has been
 * an English literal since it was written.
 *
 * Batch 66 used it for one thing — a discount refusal — and left the rest of
 * the page English, which read worse than the uniformly English page it
 * replaced: a French sentence surrounded by English labels looks like a bug
 * rather than like progress. **B66-004** was that gap, and Batch 67 closes it:
 * every shopper-visible word on the checkout and the confirmation now lives
 * here, in both languages.
 *
 * **Why not the admin's catalogue.** `packages/ui` is React and ships in the
 * admin bundle; the API does not depend on it and should not, for a string
 * table a shopper needs and an admin never loads. The two are kept honest by
 * tests rather than by convention: `discount-refusals.test.mjs` asserts every
 * key the discounts domain can emit resolves here in BOTH languages, and
 * `checkout-copy.test.mjs` asserts the two catalogues in THIS file hold the
 * same key set and that the page renders no English literal it did not get
 * from here.
 *
 * The fallback chain is the admin's: `fr-CA → fr → en → the key itself`. A
 * missing key renders as the key, because a shopper seeing `discount.notValid`
 * is a bug somebody reports and a shopper seeing nothing is a bug nobody does.
 * Layer: application (pure).
 */

/** One locale's strings, flat — nesting only moves the problem. */
type Catalogue = Readonly<Record<string, string>>;

const EN: Catalogue = {
  'discount.notValid': 'That code is not valid.',
  'discount.notActive': 'That code is not active.',
  'discount.notStarted': 'That code starts on {starts}.',
  'discount.ended': 'That code ended on {ends}.',
  'discount.usedUp': 'That code has been used as many times as it allows.',
  'discount.belowMinimum': 'Add {shortfall} more to use this code.',
  'discount.currencyMismatch': 'That code is in {expected}, and this basket is in {basket}.',
  'discount.basketInvalid': 'This basket cannot take a discount.',

  // --- the checkout's own chrome (**B66-004**) --------------------------------
  'checkout.title': 'Checkout',
  'checkout.heading': 'Checkout',
  'checkout.section.order': 'Your order',
  'checkout.subtotal': 'Subtotal',
  'checkout.discountLine': 'Discount — {code}',
  'checkout.deliveryLine': 'Delivery — {name}',
  'checkout.tax': 'Tax',
  'checkout.total': 'Total',
  'checkout.giftCardLine': 'Gift card',
  'checkout.giftCardLineNamed': 'Gift card — •••• {lastFour}',
  'checkout.leftToPay': 'Left to pay',
  'checkout.todo.title': 'Before you can place this order:',
  'checkout.missing.lines': 'There is nothing in this order.',
  'checkout.missing.email': 'Enter an email address so we can send your confirmation.',
  'checkout.missing.shipping_address': 'Enter the address this should be delivered to.',
  'checkout.missing.phone': 'Add a phone number — the shop needs to ring you about collection.',
  'checkout.missing.shipping_rate': 'Choose how you would like this delivered.',
  'checkout.missing.tax': 'This store has not finished setting up tax. Please contact them.',
  'checkout.missing.payment_method': 'Choose how you would like to pay.',
  'checkout.section.contact': 'Contact',
  'checkout.field.email': 'Email',
  'checkout.section.address': 'Delivery address',
  'checkout.field.name': 'Full name',
  'checkout.field.line1': 'Address',
  'checkout.field.line2': 'Address line 2',
  'checkout.field.city': 'City',
  'checkout.field.postalCode': 'Postcode',
  'checkout.field.countryCode': 'Country code (e.g. GB)',
  'checkout.field.phone': 'Phone (needed for collection)',
  'checkout.action.saveContact': 'Save contact and address',
  'checkout.section.discount': 'Discount code',
  'checkout.field.discountCode': 'Discount code',
  'checkout.action.applyCode': 'Apply code',
  'checkout.section.giftCard': 'Gift card',
  'checkout.giftCard.applied': 'Card •••• {lastFour} is paying {amount} of this order.',
  'checkout.field.giftCardCode': 'Gift card code',
  'checkout.action.applyGiftCard': 'Apply gift card',
  'checkout.action.replaceGiftCard': 'Replace or remove card',
  'checkout.section.delivery': 'Delivery',
  'checkout.action.chooseDelivery': 'Choose delivery',
  'checkout.delivery.none': 'No delivery methods are available for this address yet.',
  'checkout.section.payment': 'Payment',
  'checkout.action.choosePayment': 'Choose payment',
  'checkout.payment.none': 'This store has no payment methods set up yet.',
  'checkout.action.placeOrder': 'Place order',

  // --- the page the customer keeps -------------------------------------------
  'confirmation.title': 'Order {reference}',
  'confirmation.heading': 'Thank you — your order is placed',
  'confirmation.reference': 'Order reference',
  'confirmation.total': 'Total',
  'confirmation.paidByGiftCard': 'Paid by gift card',
  'confirmation.leftToPay': 'Left to pay',
  'confirmation.sentTo': 'Confirmation sent to',
  'confirmation.howToPay': 'How to pay',
  'confirmation.continue': 'Continue shopping',

  // --- the replies a shopper hits when a step cannot happen (**B67-004**) -----
  'checkout.error.noOrders': 'This store cannot take orders yet.',
  'checkout.error.nothingToCheckOut': 'There is nothing to check out.',
  'checkout.error.noSuchCheckout': 'No such checkout.',
  'checkout.error.noSuchOrder': 'No such order.',
  'checkout.error.giftCardsOff':
    'This store is not accepting gift cards. Remove the card to place this order.',

  // --- a theme that used more than one page may -------------------------------
  'store.limit.heading': 'This page can’t be shown right now',
  'store.limit.body': 'Please try again in a moment.',
  'store.limit.previewHeading': 'This theme can’t show this page',
  'store.limit.time': '{template} took too long to render and was stopped.',
  'store.limit.memory': '{template} used too much memory and was stopped.',
  'store.limit.size': '{template} makes a page that is too large.',
  'store.limit.crash': '{template} stopped the page from being rendered.',

  // --- the page on a host with no shop behind it ------------------------------
  'store.notFound.title': 'Store not available',
  'store.notFound.heading': 'There’s no store at this address',
  'store.notFound.host': 'Nothing is published at {host}.',
  'store.notFound.body':
    'The address may be mistyped, or the store may have moved or closed. If you were sent here by a link, whoever shared it will know where the shop lives now.',
  'store.notFound.about': 'About {platform}',
  'store.unavailable.heading': 'This store is unavailable right now',
  'store.unavailable.body': 'Please try again later.',
  'store.noTheme.heading': 'This store has no theme yet',
  'store.noTheme.host': 'Nothing is published at {host} until a theme is installed.',
  'store.noTheme.body':
    'If this is your store, choose a theme in your admin under Online Store and it will start answering here. Nothing else is wrong with it.',
  'store.suspended.heading': 'This store is unavailable',
  'store.suspended.body':
    'It cannot be visited right now. If you were expecting something from it, contact its owner directly.',
  'store.footer': 'Hosted on {platform}. Need a hand?',

  // --- the replies a shopper reads elsewhere on the storefront (**B68-006**) --
  'storefront.error.crossOrigin': 'That request did not come from this store.',
  'storefront.error.cartFields': 'A variant and a quantity are required.',
  'storefront.error.productUnavailable': 'That product is not available.',
  'storefront.error.noSuchEndpoint': 'No such endpoint.',
  'storefront.error.noSuchSection': 'No such section.',
  'storefront.error.sectionIdRequired': 'A section_id is required.',
  'storefront.error.productAndSectionRequired': 'A product_id and a section_id are required.',
  'storefront.error.noRequests': 'This store cannot take requests yet.',
  'storefront.error.emailRequired': 'A valid email address is required to send this request.',
  'storefront.error.requestEmpty': 'There is nothing in this request to send.',
  'storefront.list.empty': 'Nothing has been published here yet.',
  'storefront.list.first': 'Back to the first page',
  'storefront.list.nothing': 'There is nothing on this page.',
  'storefront.list.previous': 'Previous page',
  'storefront.list.next': 'Next page',
  'storefront.value.yes': 'Yes',
  'storefront.value.no': 'No',
  'storefront.error.tooMany': 'Too many attempts. Please wait a moment and try again.',
  // --- a form the storefront would not take ---
  'storefront.form.unknown_form': 'That form is not one this store accepts.',
  'storefront.form.cross_origin': 'This form was sent from somewhere else and was not accepted.',
  'storefront.form.needs_session': 'You need to be signed in to do that.',
  'storefront.form.bad_token': 'That form has expired. Reload the page and try again.',
  'storefront.form.closed': 'This store is not accepting messages at the moment.',
  'storefront.form.notAvailable': 'That is not available on this store yet.',
  'storefront.form.failed': 'Something went wrong sending that. Please try again.',
  'storefront.form.tooLong': 'That is longer than this form accepts.',
  'storefront.address.tooLong': 'That address is too long.',
  'storefront.address.broken': 'That address is not complete. Check it and try again.',
  'storefront.request.broken': 'Your browser sent something we could not read. Please try again.',
  'storefront.home': 'Go to the home page',
  'storefront.pageNotFound': 'Page not found',
  'storefront.search.title': 'Search',
  'storefront.search.titleFor': 'Search: {terms}',
  'storefront.blog.description': 'Posts from {blog}, on {shop}.',
  'storefront.form.email.required': 'Enter an email address we can reply to.',
  'storefront.form.email.invalid': 'That doesn’t look like an email address.',
  'storefront.form.email.tooLong': 'That email address is too long.',
  'storefront.form.body.required': 'Add a message so we know how to help.',
  'storefront.form.product.required': 'Choose a product to request a quote for.',
  'storefront.form.password.required': 'Enter your password.',
  'storefront.form.password.tooShort': 'Use at least 8 characters.',
  'storefront.form.author.required': 'Add your name.',
  'storefront.form.comment.required': 'Write a comment before posting.',
  'storefront.form.field.form': 'Form',
  'storefront.form.field.name': 'Name',
  'storefront.form.field.author': 'Name',
  'storefront.form.field.email': 'Email',
  'storefront.form.field.body': 'Message',
  'storefront.form.field.password': 'Password',
  'storefront.form.field.product_id': 'Product',
  // --- posting a comment on a blog post ---
  'storefront.comment.refused': 'This comment was sent from somewhere else and was not accepted.',
  'storefront.comment.closed': 'Comments are closed on this post.',
  'storefront.comment.failed': 'Something went wrong posting your comment. Please try again.',
  'storefront.comment.tooLong': 'Use {max} characters or fewer.',
  'storefront.comment.author.required': 'Enter your name.',
  'storefront.comment.author.invalid': 'Enter your name.',
  'storefront.comment.email.required': 'Enter your email address.',
  'storefront.comment.email.invalid': 'Enter a valid email address.',
  'storefront.comment.body.required': 'Write a comment before posting.',
  'storefront.comment.body.invalid': 'Write a comment before posting.',
  'storefront.comment.field.author': 'Name',
  'storefront.comment.field.email': 'Email',
  'storefront.comment.field.body': 'Comment',
  'storefront.comment.field.form': 'Form',
  // --- a private store's password page ---
  'storefront.password.heading': 'This site is private',
  'storefront.password.body': 'Enter the password to visit it.',
  'storefront.password.shut': 'It is not open to visitors yet. Please come back later.',
  'storefront.password.label': 'Password',
  'storefront.password.submit': 'Enter',
  'storefront.password.required': 'Enter the password.',
  'storefront.password.wrong': 'That password is not right. Check it and try again.',
  'storefront.error.previewExpired': 'This preview link has expired. Open the preview again from the admin.',
  'storefront.error.contentPreviewRefused': 'This preview link has expired or is not valid. Open a new preview from the admin.',

  // --- cookies and privacy choices, on every page of a theme -------------------
  'privacy.title': 'Cookies on this site',
  'privacy.text': 'We use cookies and similar tools that the site needs to work. With your permission we also use some to remember your preferences, to see how the site is used, and for marketing.',
  'privacy.policy': 'Privacy policy',
  'privacy.accept': 'Accept all',
  'privacy.decline': 'Decline',
  'privacy.manage': 'Manage preferences',
  'privacy.save': 'Save my choices',
  'privacy.close': 'Close',
  'privacy.links': 'Privacy',
  'privacy.choices': 'Cookie preferences',
  'privacy.necessary': 'Necessary',
  'privacy.necessary.help': 'Needed for the site to work, so they are always on.',
  'privacy.preferences': 'Preferences',
  'privacy.preferences.help': 'Remember what you chose here.',
  'privacy.analytics': 'Analytics',
  'privacy.analytics.help': 'Show us how the site is used.',
  'privacy.marketing': 'Marketing',
  'privacy.marketing.help': 'Used for advertising, and for films and maps from other sites.',
  'privacy.embed': 'This comes from another site, which may set marketing cookies.',
  'privacy.embed.open': 'Change cookie preferences',
  'privacy.out.link': 'Your privacy choices',
  'privacy.out.title': 'Your privacy choices',
  'privacy.out.text': 'You can ask us not to sell your personal data or share it for advertising. The choice applies to this browser and is remembered here for a year.',
  'privacy.out.do': 'Opt out',
  'privacy.out.undo': 'Take my opt-out back',
  'privacy.out.done': 'You have opted out in this browser.',
  'privacy.out.signal': 'Your browser sends a privacy signal, so you are already opted out here.',
  'privacy.out.noscript': 'This button needs JavaScript. Without it, the tools this choice is about are not loaded.',
};

const FR: Catalogue = {
  'discount.notValid': 'Ce code n’est pas valide.',
  'discount.notActive': 'Ce code n’est pas actif.',
  'discount.notStarted': 'Ce code commence le {starts}.',
  'discount.ended': 'Ce code a pris fin le {ends}.',
  'discount.usedUp': 'Ce code a été utilisé le nombre de fois qu’il autorise.',
  'discount.belowMinimum': 'Ajoutez {shortfall} de plus pour utiliser ce code.',
  'discount.currencyMismatch': 'Ce code est en {expected}, et ce panier est en {basket}.',
  'discount.basketInvalid': 'Ce panier ne peut pas recevoir de réduction.',

  'checkout.title': 'Paiement',
  'checkout.heading': 'Paiement',
  'checkout.section.order': 'Votre commande',
  'checkout.subtotal': 'Sous-total',
  'checkout.discountLine': 'Remise — {code}',
  'checkout.deliveryLine': 'Livraison — {name}',
  'checkout.tax': 'Taxes',
  'checkout.total': 'Total',
  'checkout.giftCardLine': 'Carte-cadeau',
  'checkout.giftCardLineNamed': 'Carte-cadeau — •••• {lastFour}',
  'checkout.leftToPay': 'Reste à payer',
  'checkout.todo.title': 'Avant de passer cette commande :',
  'checkout.missing.lines': 'Cette commande est vide.',
  'checkout.missing.email': 'Indiquez une adresse e-mail pour recevoir votre confirmation.',
  'checkout.missing.shipping_address': 'Indiquez l’adresse de livraison.',
  'checkout.missing.phone':
    'Ajoutez un numéro de téléphone — la boutique doit pouvoir vous joindre pour le retrait.',
  'checkout.missing.shipping_rate': 'Choisissez le mode de livraison.',
  'checkout.missing.tax':
    'Cette boutique n’a pas terminé la configuration des taxes. Veuillez la contacter.',
  'checkout.missing.payment_method': 'Choisissez le mode de paiement.',
  'checkout.section.contact': 'Coordonnées',
  'checkout.field.email': 'E-mail',
  'checkout.section.address': 'Adresse de livraison',
  'checkout.field.name': 'Nom complet',
  'checkout.field.line1': 'Adresse',
  'checkout.field.line2': 'Complément d’adresse',
  'checkout.field.city': 'Ville',
  'checkout.field.postalCode': 'Code postal',
  'checkout.field.countryCode': 'Code de pays (par ex. CA)',
  'checkout.field.phone': 'Téléphone (nécessaire pour le retrait)',
  'checkout.action.saveContact': 'Enregistrer les coordonnées et l’adresse',
  'checkout.section.discount': 'Code de remise',
  'checkout.field.discountCode': 'Code de remise',
  'checkout.action.applyCode': 'Appliquer le code',
  'checkout.section.giftCard': 'Carte-cadeau',
  'checkout.giftCard.applied': 'La carte •••• {lastFour} paie {amount} de cette commande.',
  'checkout.field.giftCardCode': 'Code de carte-cadeau',
  'checkout.action.applyGiftCard': 'Appliquer la carte-cadeau',
  'checkout.action.replaceGiftCard': 'Remplacer ou retirer la carte',
  'checkout.section.delivery': 'Livraison',
  'checkout.action.chooseDelivery': 'Choisir la livraison',
  'checkout.delivery.none': 'Aucun mode de livraison n’est disponible pour cette adresse.',
  'checkout.section.payment': 'Paiement',
  'checkout.action.choosePayment': 'Choisir le paiement',
  'checkout.payment.none': 'Cette boutique n’a pas encore configuré de mode de paiement.',
  'checkout.action.placeOrder': 'Passer la commande',

  'confirmation.title': 'Commande {reference}',
  'confirmation.heading': 'Merci — votre commande est enregistrée',
  'confirmation.reference': 'Numéro de commande',
  'confirmation.total': 'Total',
  'confirmation.paidByGiftCard': 'Payé par carte-cadeau',
  'confirmation.leftToPay': 'Reste à payer',
  'confirmation.sentTo': 'Confirmation envoyée à',
  'confirmation.howToPay': 'Comment payer',
  'confirmation.continue': 'Continuer vos achats',

  'checkout.error.noOrders': 'Cette boutique ne peut pas encore recevoir de commandes.',
  'checkout.error.nothingToCheckOut': 'Il n’y a rien à commander.',
  'checkout.error.noSuchCheckout': 'Cette commande est introuvable.',
  'checkout.error.noSuchOrder': 'Cette commande est introuvable.',
  'checkout.error.giftCardsOff':
    'Cette boutique n’accepte pas les cartes-cadeaux. Retirez la carte pour passer la commande.',

  // --- a theme that used more than one page may -------------------------------
  'store.limit.heading': 'Cette page ne peut pas être affichée pour le moment',
  'store.limit.body': 'Veuillez réessayer dans un instant.',
  'store.limit.previewHeading': 'Ce thème ne peut pas afficher cette page',
  'store.limit.time': 'Le rendu de {template} a pris trop de temps et a été interrompu.',
  'store.limit.memory': '{template} a utilisé trop de mémoire et a été interrompu.',
  'store.limit.size': '{template} produit une page trop volumineuse.',
  'store.limit.crash': '{template} a empêché le rendu de la page.',
  'store.notFound.title': 'Boutique indisponible',
  'store.notFound.heading': 'Il n’y a aucune boutique à cette adresse',
  'store.notFound.host': 'Rien n’est publié à l’adresse {host}.',
  'store.notFound.body':
    'L’adresse est peut-être mal saisie, ou la boutique a déménagé ou fermé. Si vous êtes arrivé ici par un lien, la personne qui l’a partagé saura où se trouve la boutique.',
  'store.notFound.about': 'À propos de {platform}',
  'store.unavailable.heading': 'Cette boutique est indisponible pour le moment',
  'store.unavailable.body': 'Veuillez réessayer plus tard.',
  'store.noTheme.heading': 'Cette boutique n’a pas encore de thème',
  'store.noTheme.host': 'Rien n’est publié à l’adresse {host} tant qu’un thème n’est pas installé.',
  'store.noTheme.body':
    'S’il s’agit de votre boutique, choisissez un thème dans votre administration, sous Boutique en ligne, et elle commencera à répondre ici. Rien d’autre ne cloche.',
  'store.suspended.heading': 'Cette boutique est indisponible',
  'store.suspended.body':
    'Il n’est pas possible de la visiter pour le moment. Si vous attendiez quelque chose de sa part, communiquez directement avec son propriétaire.',
  'store.footer': 'Hébergé sur {platform}. Besoin d’aide ?',

  'storefront.error.crossOrigin': 'Cette requête ne provient pas de cette boutique.',
  'storefront.error.cartFields': 'Une variante et une quantité sont requises.',
  'storefront.error.productUnavailable': 'Ce produit n’est pas disponible.',
  'storefront.error.noSuchEndpoint': 'Cette adresse n’existe pas.',
  'storefront.error.noSuchSection': 'Cette section n’existe pas.',
  'storefront.error.sectionIdRequired': 'Un section_id est requis.',
  'storefront.error.productAndSectionRequired': 'Un product_id et un section_id sont requis.',
  'storefront.error.noRequests': 'Cette boutique ne peut pas encore recevoir de demandes.',
  'storefront.error.emailRequired':
    'Une adresse e-mail valide est requise pour envoyer cette demande.',
  'storefront.error.requestEmpty': 'Cette demande ne contient rien à envoyer.',
  'storefront.list.empty': 'Rien n’a encore été publié ici.',
  'storefront.list.first': 'Retour à la première page',
  'storefront.list.nothing': 'Il n’y a rien sur cette page.',
  'storefront.list.previous': 'Page précédente',
  'storefront.list.next': 'Page suivante',
  'storefront.value.yes': 'Oui',
  'storefront.value.no': 'Non',
  'storefront.error.tooMany': 'Trop de tentatives. Veuillez patienter un instant et réessayer.',
  // --- a form the storefront would not take ---
  'storefront.form.unknown_form': 'Cette boutique n’accepte pas ce formulaire.',
  'storefront.form.cross_origin': 'Ce formulaire a été envoyé depuis un autre site et n’a pas été accepté.',
  'storefront.form.needs_session': 'Vous devez être connecté pour faire cela.',
  'storefront.form.bad_token': 'Ce formulaire a expiré. Rechargez la page et réessayez.',
  'storefront.form.closed': 'Cette boutique ne reçoit pas de messages pour le moment.',
  'storefront.form.notAvailable': 'Ce n’est pas encore possible sur cette boutique.',
  'storefront.form.failed': 'L’envoi a échoué. Veuillez réessayer.',
  'storefront.form.tooLong': 'Ce texte est plus long que ce que le formulaire accepte.',
  'storefront.address.tooLong': 'Cette adresse est trop longue.',
  'storefront.address.broken': 'Cette adresse est incomplète. Vérifiez-la et réessayez.',
  'storefront.request.broken': 'Votre navigateur a envoyé une demande que nous n’avons pas pu lire. Veuillez réessayer.',
  'storefront.home': 'Aller à la page d’accueil',
  'storefront.pageNotFound': 'Page introuvable',
  'storefront.search.title': 'Recherche',
  'storefront.search.titleFor': 'Recherche : {terms}',
  'storefront.blog.description': 'Les articles de {blog}, sur {shop}.',
  'storefront.form.email.required': 'Entrez une adresse e-mail où nous pourrons vous répondre.',
  'storefront.form.email.invalid': 'Cela ne ressemble pas à une adresse e-mail.',
  'storefront.form.email.tooLong': 'Cette adresse e-mail est trop longue.',
  'storefront.form.body.required': 'Ajoutez un message pour que nous sachions comment vous aider.',
  'storefront.form.product.required': 'Choisissez le produit pour lequel vous demandez un devis.',
  'storefront.form.password.required': 'Entrez votre mot de passe.',
  'storefront.form.password.tooShort': 'Utilisez au moins 8 caractères.',
  'storefront.form.author.required': 'Ajoutez votre nom.',
  'storefront.form.comment.required': 'Écrivez un commentaire avant de l’envoyer.',
  'storefront.form.field.form': 'Formulaire',
  'storefront.form.field.name': 'Nom',
  'storefront.form.field.author': 'Nom',
  'storefront.form.field.email': 'E-mail',
  'storefront.form.field.body': 'Votre message',
  'storefront.form.field.password': 'Mot de passe',
  'storefront.form.field.product_id': 'Produit',
  // --- posting a comment on a blog post ---
  'storefront.comment.refused': 'Ce commentaire a été envoyé depuis un autre site et n’a pas été accepté.',
  'storefront.comment.closed': 'Les commentaires sont fermés pour cet article.',
  'storefront.comment.failed': 'Votre commentaire n’a pas pu être publié. Veuillez réessayer.',
  'storefront.comment.tooLong': 'Utilisez {max} caractères au maximum.',
  'storefront.comment.author.required': 'Entrez votre nom.',
  'storefront.comment.author.invalid': 'Entrez votre nom.',
  'storefront.comment.email.required': 'Entrez votre adresse e-mail.',
  'storefront.comment.email.invalid': 'Entrez une adresse e-mail valide.',
  'storefront.comment.body.required': 'Écrivez un commentaire avant de l’envoyer.',
  'storefront.comment.body.invalid': 'Écrivez un commentaire avant de l’envoyer.',
  'storefront.comment.field.author': 'Nom',
  'storefront.comment.field.email': 'E-mail',
  'storefront.comment.field.body': 'Commentaire',
  'storefront.comment.field.form': 'Formulaire',
  // --- a private store's password page ---
  'storefront.password.heading': 'Ce site est privé',
  'storefront.password.body': 'Saisissez le mot de passe pour le visiter.',
  'storefront.password.shut': 'Il n’est pas encore ouvert aux visiteurs. Merci de revenir plus tard.',
  'storefront.password.label': 'Mot de passe',
  'storefront.password.submit': 'Entrer',
  'storefront.password.required': 'Saisissez le mot de passe.',
  'storefront.password.wrong': 'Ce mot de passe est incorrect. Vérifiez-le et réessayez.',
  'storefront.error.previewExpired':
    'Ce lien d’aperçu a expiré. Ouvrez de nouveau l’aperçu depuis l’interface d’administration.',
  'storefront.error.contentPreviewRefused': 'Ce lien d’aperçu a expiré ou n’est pas valide. Ouvrez un nouvel aperçu depuis l’administration.',

  // --- cookies and privacy choices, on every page of a theme -------------------
  'privacy.title': 'Les cookies sur ce site',
  'privacy.text': 'Nous utilisons des cookies et des outils similaires nécessaires au fonctionnement du site. Avec votre accord, nous en utilisons aussi pour mémoriser vos préférences, mesurer l’utilisation du site et faire du marketing.',
  'privacy.policy': 'Politique de confidentialité',
  'privacy.accept': 'Tout accepter',
  'privacy.decline': 'Refuser',
  'privacy.manage': 'Gérer les préférences',
  'privacy.save': 'Enregistrer mes choix',
  'privacy.close': 'Fermer',
  'privacy.links': 'Confidentialité',
  'privacy.choices': 'Préférences de cookies',
  'privacy.necessary': 'Nécessaires',
  'privacy.necessary.help': 'Indispensables au fonctionnement du site, donc toujours actifs.',
  'privacy.preferences': 'Préférences',
  'privacy.preferences.help': 'Mémorisent ce que vous avez choisi ici.',
  'privacy.analytics': 'Mesure d’audience',
  'privacy.analytics.help': 'Nous montrent comment le site est utilisé.',
  'privacy.marketing': 'Marketing',
  'privacy.marketing.help': 'Servent à la publicité, ainsi qu’aux vidéos et aux cartes d’autres sites.',
  'privacy.embed': 'Ce contenu vient d’un autre site, qui peut déposer des cookies marketing.',
  'privacy.embed.open': 'Modifier les préférences de cookies',
  'privacy.out.link': 'Vos choix de confidentialité',
  'privacy.out.title': 'Vos choix de confidentialité',
  'privacy.out.text': 'Vous pouvez nous demander de ne pas vendre vos données personnelles ni de les partager à des fins publicitaires. Ce choix vaut pour ce navigateur et y est mémorisé pendant un an.',
  'privacy.out.do': 'M’opposer',
  'privacy.out.undo': 'Annuler mon opposition',
  'privacy.out.done': 'Votre opposition est enregistrée dans ce navigateur.',
  'privacy.out.signal': 'Votre navigateur envoie un signal de confidentialité : votre opposition est donc déjà prise en compte ici.',
  'privacy.out.noscript': 'Ce bouton a besoin de JavaScript. Sans lui, les outils concernés par ce choix ne sont pas chargés.',
};

const CATALOGUES: Readonly<Record<string, Catalogue>> = { en: EN, fr: FR };

/** Every key this file answers for, so a test can sweep them. */
export const SHOPPER_MESSAGE_KEYS: readonly string[] = Object.keys(EN);

/** Every language it answers in. */
export const SHOPPER_LOCALES: readonly string[] = Object.keys(CATALOGUES);

/**
 * `fr-CA` asks for Canadian French, then French, then English.
 *
 * The same chain the admin walks, for the same reason: a region falls back to
 * its language and every language falls back to the one that is complete.
 */
function chain(locale: string): readonly string[] {
  const wanted = locale.trim().toLowerCase();
  if (wanted === '') return ['en'];

  const language = wanted.split('-')[0]!;
  return [...new Set([wanted, language, 'en'])];
}

/**
 * Fills `{name}` placeholders, leaving a missing one in place.
 *
 * `Add {shortfall} more` on a page is a bug somebody can see; `Add undefined
 * more` is a bug somebody ships.
 */
function interpolate(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in values ? String(values[name]) : whole,
  );
}

/**
 * A refusal, in the shopper's language.
 *
 * `fallback` is what to show when the key has no entry — the English sentence a
 * caller already had. Gift-card refusals travel through the same path and have
 * not been migrated, so they render their own words rather than a raw key
 * (their keys are dated in the register, not silently swallowed here).
 */
export function shopperMessage(
  locale: string,
  key: string,
  values: Readonly<Record<string, string | number>> = {},
  fallback?: string,
): string {
  for (const candidate of chain(locale)) {
    const template = CATALOGUES[candidate]?.[key];
    if (template !== undefined) return interpolate(template, values);
  }
  return fallback ?? key;
}
