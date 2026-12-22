-- Everyone signs in with Google now, so stored password hashes have no use.
DELETE FROM "accounts" WHERE "provider_id" = 'credential';
