import assert from "node:assert/strict";
import test from "node:test";
import { zodResolver } from "@hookform/resolvers/zod";
import { insertEntidadeSchema, insertLeadSchema, userSettingsSchema } from "../../shared/schema";

test("the entity form accepts existing IDs, applies defaults and reports invalid fields", async () => {
  const resolve = zodResolver(insertEntidadeSchema);
  const options = { fields: {}, shouldUseNativeValidation: false };
  const entity = { nome: "Oficina de teste", entidadeTipoId: "00000000-0000-0000-0000-000000000001" };
  const valid = await resolve(entity, undefined, options);
  assert.deepEqual(valid.errors, {});
  assert.deepEqual(valid.values, { ...entity, countryCode: "PT" });

  const invalid = await resolve({ ...entity, nif: "1111111110", entidadeTipoId: "inválido" }, undefined, options);
  assert.ok(invalid.errors.entidadeTipoId);
  assert.ok(invalid.errors.nif);
  assert.deepEqual(invalid.values, {});
  assert.deepEqual(insertLeadSchema.parse({ titulo: "Teste", entidadeId: entity.entidadeTipoId }),
    { titulo: "Teste", entidadeId: entity.entidadeTipoId, estado: "novo", moeda: "EUR" });
});

test("partial settings update only the submitted groups and retain their nested defaults", () => {
  assert.deepEqual(userSettingsSchema.parse(undefined), {});
  assert.deepEqual(userSettingsSchema.parse({ homePage: "visitas" }), { homePage: "visitas" });
  assert.deepEqual(userSettingsSchema.parse({ notifications: { emailTaskReminders: true } }), {
    notifications: { emailTaskReminders: true, emailVisitReminders: false },
  });
});
