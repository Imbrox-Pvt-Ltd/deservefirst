-- Stores, seats and permissions that may have crossed from one organisation
-- into another, before POST /stores stopped believing an organizationId in the
-- body and roles stopped counting outside their own organisation, or before a
-- partner's stores got an organisation of the partner's own.
--
-- READ ONLY. It changes nothing, and the transaction refuses to let it. Run it
-- against a copy if you have one, with an account that may only SELECT:
--
--   mysql --table -h HOST -u USER -p DATABASE < tools/security/stores-in-another-organisation.sql
--   psql "$DATABASE_URL" -f tools/security/stores-in-another-organisation.sql
--
-- The output holds names and email addresses. Treat it as private.
--
-- Every row is a question, not a verdict. Ask the organisation whether it knows
-- the person. An empty result is good news and not proof: rows removed from the
-- database, or with rewritten dates, cannot be found here.

START TRANSACTION READ ONLY;

-- 1. STORES. Somebody opened a store in an organisation that already had people
--    in it, and had never belonged to it before. That is what the hole looked
--    like. `by_partner` = 1 is usually innocent: an agency building for a client.
WITH opened AS (
  SELECT s.id AS store_id, s.name AS store_name, s.handle, s.status AS store_status,
         s.organization_id, m.user_id, m.created_at AS opened_at
  FROM stores s
  JOIN memberships m ON m.store_id = s.id AND m.invited_by IS NULL
  WHERE NOT EXISTS (
          SELECT 1 FROM memberships first_seat
          WHERE first_seat.store_id = s.id AND first_seat.created_at < m.created_at)
    AND NOT EXISTS (
          SELECT 1 FROM memberships own
          WHERE own.organization_id = s.organization_id AND own.user_id = m.user_id
            AND own.created_at < m.created_at)
    AND NOT EXISTS (
          SELECT 1 FROM role_assignments held
          WHERE held.organization_id = s.organization_id AND held.user_id = m.user_id
            AND held.created_at < m.created_at)
    AND EXISTS (
          SELECT 1 FROM memberships others
          WHERE others.organization_id = s.organization_id AND others.user_id <> m.user_id
            AND others.created_at < m.created_at)
)
SELECT '1 store' AS finding, o.name AS organisation, opened.organization_id,
       opened.store_name, opened.handle, opened.store_id, opened.store_status,
       u.email AS opened_by, opened.user_id, u.created_at AS account_created, opened.opened_at,
       CASE WHEN EXISTS (SELECT 1 FROM partner_store_links l
                         WHERE l.store_id = opened.store_id AND l.created_by_partner = TRUE)
            THEN 1 ELSE 0 END AS by_partner
FROM opened
JOIN organizations o ON o.id = opened.organization_id
LEFT JOIN users u ON u.id = opened.user_id
ORDER BY opened.opened_at;

-- 2. SEATS handed out from there. People invited into an organisation by
--    somebody whose own way in was a store from the first list.
WITH opened AS (
  SELECT s.organization_id, m.user_id, m.created_at AS opened_at
  FROM stores s
  JOIN memberships m ON m.store_id = s.id AND m.invited_by IS NULL
  WHERE NOT EXISTS (
          SELECT 1 FROM memberships first_seat
          WHERE first_seat.store_id = s.id AND first_seat.created_at < m.created_at)
    AND NOT EXISTS (
          SELECT 1 FROM memberships own
          WHERE own.organization_id = s.organization_id AND own.user_id = m.user_id
            AND own.created_at < m.created_at)
    AND NOT EXISTS (
          SELECT 1 FROM role_assignments held
          WHERE held.organization_id = s.organization_id AND held.user_id = m.user_id
            AND held.created_at < m.created_at)
    AND EXISTS (
          SELECT 1 FROM memberships others
          WHERE others.organization_id = s.organization_id AND others.user_id <> m.user_id
            AND others.created_at < m.created_at)
)
SELECT '2 seat' AS finding, o.name AS organisation, seat.organization_id,
       u.email AS person, seat.user_id, seat.store_id, seat.status,
       inviter.email AS invited_by, seat.created_at AS invited_at
FROM opened
JOIN memberships seat ON seat.organization_id = opened.organization_id
                     AND seat.invited_by = opened.user_id AND seat.created_at >= opened.opened_at
JOIN organizations o ON o.id = seat.organization_id
LEFT JOIN users u ON u.id = seat.user_id
LEFT JOIN users inviter ON inviter.id = opened.user_id
ORDER BY seat.created_at;

-- 3. PERMISSIONS. People with a seat in one organisation's store and an
--    organisation-wide role in another. The seat is probably genuine. Until the
--    fix, their role from `role_from` also counted in `store_name`, so they could
--    do more there than they were given. The fix ends that; nothing to delete.
SELECT DISTINCT '3 permissions' AS finding, here.name AS organisation, s.name AS store_name, s.id AS store_id,
       u.email AS person, m.user_id, m.status, r.name AS role_name, home.name AS role_from
FROM memberships m
JOIN stores s ON s.id = m.store_id
JOIN role_assignments ra ON ra.user_id = m.user_id AND ra.store_id IS NULL
                        AND ra.organization_id <> s.organization_id
JOIN roles r ON r.id = ra.role_id AND r.deleted_at IS NULL AND r.category <> 'platform'
JOIN organizations here ON here.id = s.organization_id
JOIN organizations home ON home.id = ra.organization_id
LEFT JOIN users u ON u.id = m.user_id
WHERE m.deleted_at IS NULL
ORDER BY organisation, store_name, person;

-- 4. PARTNER STORES in somebody else's organisation. Any member of staff could
--    open a partner account and build a store with it, and the store landed in
--    the organisation they work for, with them as its administrator.
--    `may_create` = 1 means they hold a role that lets them open stores there
--    anyway, so usually innocent; look at the 0s first. A store handed over to a
--    client since is listed too.
WITH built AS (
  SELECT s.id AS store_id, s.name AS store_name, s.handle, s.status AS store_status,
         s.organization_id, s.created_at AS opened_at, p.name AS partner_name, m.user_id
  FROM partner_store_links l
  JOIN partners p ON p.id = l.partner_id
  JOIN stores s ON s.id = l.store_id
  JOIN memberships m ON m.store_id = s.id AND m.invited_by IS NULL
  WHERE (p.organization_id IS NULL OR p.organization_id <> s.organization_id)
    AND EXISTS (
          SELECT 1 FROM partner_staff ps
          WHERE ps.partner_id = p.id AND ps.user_id = m.user_id)
    AND (l.created_by_partner = TRUE
         OR l.created_at <= s.created_at + INTERVAL '5' MINUTE)
    AND NOT EXISTS (
          SELECT 1 FROM memberships first_seat
          WHERE first_seat.store_id = s.id AND first_seat.created_at < m.created_at)
    AND EXISTS (
          SELECT 1 FROM memberships others
          WHERE others.organization_id = s.organization_id AND others.user_id <> m.user_id
            AND others.created_at < m.created_at)
)
SELECT '4 partner store' AS finding, o.name AS organisation, built.organization_id,
       built.store_name, built.handle, built.store_id, built.store_status,
       built.partner_name, u.email AS opened_by, built.user_id, built.opened_at,
       CASE WHEN EXISTS (
              SELECT 1 FROM role_assignments ra
              JOIN roles r ON r.id = ra.role_id AND r.deleted_at IS NULL
              WHERE ra.organization_id = built.organization_id AND ra.user_id = built.user_id
                AND ra.store_id IS NULL AND CONCAT(r.permissions, '') LIKE '%"stores.create"%')
            THEN 1 ELSE 0 END AS may_create
FROM built
JOIN organizations o ON o.id = built.organization_id
LEFT JOIN users u ON u.id = built.user_id
ORDER BY may_create, built.opened_at;

-- 5. SEATS in the stores of list 4 that somebody other than their builder holds.
WITH built AS (
  SELECT s.id AS store_id, s.name AS store_name, s.handle, s.status AS store_status,
         s.organization_id, s.created_at AS opened_at, p.name AS partner_name, m.user_id
  FROM partner_store_links l
  JOIN partners p ON p.id = l.partner_id
  JOIN stores s ON s.id = l.store_id
  JOIN memberships m ON m.store_id = s.id AND m.invited_by IS NULL
  WHERE (p.organization_id IS NULL OR p.organization_id <> s.organization_id)
    AND EXISTS (
          SELECT 1 FROM partner_staff ps
          WHERE ps.partner_id = p.id AND ps.user_id = m.user_id)
    AND (l.created_by_partner = TRUE
         OR l.created_at <= s.created_at + INTERVAL '5' MINUTE)
    AND NOT EXISTS (
          SELECT 1 FROM memberships first_seat
          WHERE first_seat.store_id = s.id AND first_seat.created_at < m.created_at)
    AND EXISTS (
          SELECT 1 FROM memberships others
          WHERE others.organization_id = s.organization_id AND others.user_id <> m.user_id
            AND others.created_at < m.created_at)
)
SELECT '5 partner store seat' AS finding, built.store_name, built.store_id,
       u.email AS person, seat.user_id, seat.status, inviter.email AS invited_by,
       seat.created_at AS invited_at
FROM built
JOIN memberships seat ON seat.store_id = built.store_id AND seat.user_id <> built.user_id
LEFT JOIN users u ON u.id = seat.user_id
LEFT JOIN users inviter ON inviter.id = seat.invited_by
ORDER BY seat.created_at;

ROLLBACK;
