/**
 * UI · i18n/fr.ts
 * A deliberately PARTIAL second locale.
 *
 * It exists to prove the fallback chain with something real rather than with a
 * test double: a French admin gets French where French exists and the English
 * sentence everywhere else, and no screen shows a blank or a raw key. It is not
 * a claim that this admin is translated into French — that is a content job,
 * not an engineering one, and the gap register says so.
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
  'list.empty': 'Aucune {plural} pour le moment.',
  'list.empty.filtered': 'Aucune {plural} ne correspond à ces filtres.',
  'list.search': 'Rechercher des {plural}',
  'list.filters.add': 'Ajouter un filtre…',
  'list.empty.search.title': 'Aucune {plural} trouvée',
  'list.empty.search.description': 'Modifiez les filtres ou le terme recherché',
  'list.filters.clearAll': 'Tout effacer',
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
};
