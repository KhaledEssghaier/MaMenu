import { HttpError, parseInput, requireUser, UUID_PATTERN, type Database } from "@mamenu/backend-shared";
import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";

type Handler = (req: Request, res: Response) => Promise<void>;
const handle = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => {
  fn(req, res).catch(next);
};

const uuid = z.string().regex(UUID_PATTERN);
/** Jeton des QR : 12 caractères (migration 5), ou 32 hexadécimaux (anciens) */
export const QR_TOKEN_PATTERN = /^[A-Za-z0-9_-]{12,64}$/;
const tableName = z.string().trim().min(1).max(40);
const zone = z.string().trim().max(40).nullable().optional();
/** Nombre maximum de tables créées d'un coup, et par café */
export const BULK_MAX = 50;
export const TABLES_MAX = 300;

const TABLE_COLUMNS = `id, name, zone, kind, qr_token as "qrToken", active, created_at as "createdAt"`;

/**
 * Tables et QR codes d'un café.
 * Le patron les gère ; n'importe qui peut lire, à partir d'un QR, le café et la
 * table auxquels il mène (rien d'autre : ni le patron, ni les autres tables).
 */
export function createTablesRouter(database: () => Database): Router {
  const router = Router();

  async function assertOwner(req: Request, establishmentId: string) {
    const { rows } = await database().query("select 1 from public.establishments where id = $1 and owner_id = $2", [
      establishmentId,
      req.user!.sub,
    ]);
    if (!rows[0]) throw new HttpError(404, "not_found", "Café introuvable");
  }

  /** Café d'une table, si elle appartient bien au patron connecté. */
  async function ownedTable(req: Request, tableId: string) {
    const { rows } = await database().query<{ establishment_id: string; kind: string }>(
      `select t.establishment_id, t.kind from public.dining_tables t
         join public.establishments e on e.id = t.establishment_id
        where t.id = $1 and e.owner_id = $2`,
      [tableId, req.user!.sub],
    );
    if (!rows[0]) throw new HttpError(404, "not_found", "Table introuvable");
    return rows[0];
  }

  async function countTables(establishmentId: string) {
    const { rows } = await database().query<{ n: number }>(
      "select count(*)::int as n from public.dining_tables where establishment_id = $1",
      [establishmentId],
    );
    return rows[0].n;
  }

  const duplicate = (err: unknown) => {
    if ((err as { code?: string }).code === "23505") {
      return new HttpError(409, "table_name_taken", "Une table porte déjà ce nom");
    }
    return err;
  };

  // ---------------------------------------------------------------------
  // Lecture publique d'un QR (client qui scanne)
  // ---------------------------------------------------------------------
  router.get(
    "/qr/:token",
    handle(async (req, res) => {
      const token = req.params.token;
      if (typeof token !== "string" || !QR_TOKEN_PATTERN.test(token)) {
        throw new HttpError(404, "qr_not_found", "Ce QR code n'est plus valable");
      }
      const { rows } = await database().query(
        `select e.name as "establishmentName", e.slug, t.id as "tableId", t.name as "tableName", t.kind
           from public.dining_tables t join public.establishments e on e.id = t.establishment_id
          where t.qr_token = $1 and t.active`,
        [token],
      );
      if (!rows[0]) throw new HttpError(404, "qr_not_found", "Ce QR code n'est plus valable");
      res.set("cache-control", "no-store").json(rows[0]);
    }),
  );

  // ---------------------------------------------------------------------
  // Gestion par le patron
  // ---------------------------------------------------------------------
  router.get(
    "/:establishmentId/tables",
    requireUser("owner"),
    handle(async (req, res) => {
      const establishmentId = parseInput(uuid, req.params.establishmentId);
      await assertOwner(req, establishmentId);
      const { rows } = await database().query(
        `select ${TABLE_COLUMNS} from public.dining_tables where establishment_id = $1
          order by kind = 'takeaway' desc, zone nulls first,
                   coalesce(substring(name from '[0-9]+')::int, 0), name`,
        [establishmentId],
      );
      res.json({ tables: rows });
    }),
  );

  router.post(
    "/:establishmentId/tables",
    requireUser("owner"),
    handle(async (req, res) => {
      const establishmentId = parseInput(uuid, req.params.establishmentId);
      const body = parseInput(z.object({ name: tableName, zone }), req.body);
      await assertOwner(req, establishmentId);
      if ((await countTables(establishmentId)) >= TABLES_MAX) {
        throw new HttpError(400, "too_many_tables", `${TABLES_MAX} tables au maximum`);
      }
      try {
        const { rows } = await database().query(
          `insert into public.dining_tables (establishment_id, name, zone) values ($1, $2, $3)
           returning ${TABLE_COLUMNS}`,
          [establishmentId, body.name, body.zone || null],
        );
        res.status(201).json(rows[0]);
      } catch (err) {
        throw duplicate(err);
      }
    }),
  );

  // « Ajouter 10 tables » : Table 1 à Table 10 (les noms déjà pris sont sautés)
  router.post(
    "/:establishmentId/tables/bulk",
    requireUser("owner"),
    handle(async (req, res) => {
      const establishmentId = parseInput(uuid, req.params.establishmentId);
      const body = parseInput(
        z
          .object({
            prefix: z.string().trim().min(1).max(30),
            from: z.number().int().min(0).max(9999),
            to: z.number().int().min(0).max(9999),
            zone,
          })
          .refine((b) => b.to >= b.from && b.to - b.from < BULK_MAX, `${BULK_MAX} tables au plus d'un coup`),
        req.body,
      );
      await assertOwner(req, establishmentId);
      const count = body.to - body.from + 1;
      if ((await countTables(establishmentId)) + count > TABLES_MAX) {
        throw new HttpError(400, "too_many_tables", `${TABLES_MAX} tables au maximum`);
      }
      const names = Array.from({ length: count }, (_, i) => `${body.prefix} ${body.from + i}`);
      const { rows } = await database().query(
        `insert into public.dining_tables (establishment_id, name, zone)
         select $1, n, $3 from unnest($2::text[]) as n
         on conflict (establishment_id, name) do nothing
         returning ${TABLE_COLUMNS}`,
        [establishmentId, names, body.zone || null],
      );
      res.status(201).json({ created: rows.length, skipped: count - rows.length, tables: rows });
    }),
  );

  router.patch(
    "/tables/:tableId",
    requireUser("owner"),
    handle(async (req, res) => {
      const tableId = parseInput(uuid, req.params.tableId);
      const body = parseInput(z.object({ name: tableName.optional(), zone, active: z.boolean().optional() }), req.body);
      await ownedTable(req, tableId);
      try {
        const { rows } = await database().query(
          `update public.dining_tables set
             name = coalesce($2, name),
             zone = case when $3::boolean then $4 else zone end,
             active = coalesce($5, active)
           where id = $1 returning ${TABLE_COLUMNS}`,
          [tableId, body.name ?? null, body.zone !== undefined, body.zone || null, body.active ?? null],
        );
        res.json(rows[0]);
      } catch (err) {
        throw duplicate(err);
      }
    }),
  );

  // Nouveau QR : l'ancien (autocollant copié ou abîmé) ne marche plus
  router.post(
    "/tables/:tableId/regenerate",
    requireUser("owner"),
    handle(async (req, res) => {
      const tableId = parseInput(uuid, req.params.tableId);
      await ownedTable(req, tableId);
      const { rows } = await database().query(
        `update public.dining_tables set qr_token = app.new_qr_token() where id = $1 returning ${TABLE_COLUMNS}`,
        [tableId],
      );
      res.json(rows[0]);
    }),
  );

  router.delete(
    "/tables/:tableId",
    requireUser("owner"),
    handle(async (req, res) => {
      const tableId = parseInput(uuid, req.params.tableId);
      const table = await ownedTable(req, tableId);
      if (table.kind === "takeaway") {
        throw new HttpError(400, "takeaway_required", "La table « À emporter » ne peut pas être supprimée");
      }
      await database().query("delete from public.dining_tables where id = $1", [tableId]);
      res.status(204).end();
    }),
  );

  return router;
}
