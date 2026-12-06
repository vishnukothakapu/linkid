-- Existing workspace snapshots begin at revision zero. All topology writers participate,
-- including group cascades, account migration and direct administrative writes.
ALTER TABLE "Workspace" ADD COLUMN "linkRevision" INTEGER NOT NULL DEFAULT 0;
CREATE FUNCTION advance_link_topology_revision() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE old_workspace text; new_workspace text;
BEGIN
  IF TG_OP = 'UPDATE' AND ROW(OLD."id", OLD."workspaceId", OLD."parentId", OLD."position", OLD."isGroup")
    IS NOT DISTINCT FROM ROW(NEW."id", NEW."workspaceId", NEW."parentId", NEW."position", NEW."isGroup") THEN
    RETURN NEW;
  END IF;
  IF TG_OP <> 'INSERT' THEN old_workspace := OLD."workspaceId"; END IF;
  IF TG_OP <> 'DELETE' THEN new_workspace := NEW."workspaceId"; END IF;
  -- Stable lock order when moving links between workspaces.
  PERFORM id FROM "Workspace" WHERE id IN (old_workspace, new_workspace) ORDER BY id FOR UPDATE;
  UPDATE "Workspace" SET "linkRevision" = "linkRevision" + 1
    WHERE id IN (old_workspace, new_workspace);
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER link_topology_revision BEFORE INSERT OR DELETE OR UPDATE OF "id", "workspaceId", "parentId", "position", "isGroup"
  ON "Link" FOR EACH ROW EXECUTE FUNCTION advance_link_topology_revision();
