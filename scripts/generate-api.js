import { writeFileSync } from "node:fs";
import { z } from "zod";
import {
  briefSchema,
  planSchema,
  updateSchema,
  importSchema,
} from "../server/schema.js";
const jsonSchema = (schema) =>
  z.toJSONSchema(schema, { target: "draft-2020-12" });
const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema) => ({ "application/json": { schema } });
const response = (description, schema) => ({
  description,
  ...(schema ? { content: json(schema) } : {}),
});
const error = (description) => response(description, ref("Error"));
const common = {
  400: error("Invalid request"),
  401: error("Authentication required"),
  403: error("Origin or CSRF verification failed"),
  429: error("Request limit reached"),
  500: error("Unexpected server error"),
};
const body = (schema) => ({ required: true, content: json(schema) });
const csrf = {
  name: "X-CSRF-Token",
  in: "header",
  required: true,
  schema: { type: "string" },
  description:
    "Session-bound token returned by login or auth/me. Mutations also require the configured Origin.",
};
const session = ref("Session");
const id = {
  name: "id",
  in: "path",
  required: true,
  schema: { type: "string", format: "uuid" },
};
const campaign = {
  type: "object",
  required: [
    "id",
    "title",
    "inputs",
    "plan",
    "status",
    "notes",
    "version",
    "createdAt",
    "updatedAt",
  ],
  properties: {
    id: { type: "string", format: "uuid" },
    title: { type: "string" },
    inputs: ref("Brief"),
    plan: ref("Plan"),
    status: { enum: ["draft", "ready", "archived"] },
    notes: { type: "string" },
    version: { type: "integer" },
    createdAt: { type: "string", format: "date-time" },
    updatedAt: { type: "string", format: "date-time" },
  },
};
const mutation = (summary, schema, responses) => ({
  summary,
  parameters: [csrf],
  requestBody: body(schema),
  responses: { ...common, ...responses },
});
const doc = {
  openapi: "3.1.0",
  info: {
    title: "campaignOS API",
    version: "1.0.0",
    description:
      "Same-origin session API. Provision users with the operator CLI. All mutations require an exact Origin header; authenticated mutations additionally require X-CSRF-Token. Errors include a readable error property. Sessions expire after eight hours.",
  },
  servers: [{ url: "/api" }],
  security: [{ sessionCookie: [] }],
  components: {
    securitySchemes: {
      sessionCookie: {
        type: "apiKey",
        in: "cookie",
        name: "__Host-campaign_session",
        description:
          "Development uses campaign_session; production uses the Secure __Host- cookie.",
      },
    },
    schemas: {
      Brief: jsonSchema(briefSchema),
      Plan: jsonSchema(planSchema),
      Update: jsonSchema(updateSchema),
      Import: jsonSchema(importSchema),
      Campaign: campaign,
      Error: {
        type: "object",
        required: ["error"],
        properties: {
          error: { type: "string" },
          requestId: { type: "string" },
          fields: { type: "object" },
        },
      },
      Session: {
        type: "object",
        required: ["user", "csrfToken"],
        properties: {
          user: {
            type: "object",
            properties: { email: { type: "string", format: "email" } },
          },
          csrfToken: { type: "string" },
          generationAvailable: {
            type: "boolean",
            description: "Included by auth/me.",
          },
        },
      },
    },
  },
  paths: {
    "/health": {
      get: {
        summary: "Check application and database health",
        security: [],
        responses: {
          200: response("Healthy", {
            type: "object",
            properties: { status: { const: "ok" } },
          }),
          500: error("Database unavailable"),
        },
      },
    },
    "/auth/login": {
      post: {
        summary: "Sign in with provisioned credentials",
        security: [],
        requestBody: body({
          type: "object",
          required: ["email", "password"],
          properties: {
            email: { type: "string", maxLength: 254 },
            password: { type: "string", maxLength: 256 },
          },
        }),
        responses: { ...common, 200: response("Session cookie set", session) },
      },
    },
    "/auth/me": {
      get: {
        summary: "Read session and generation availability",
        responses: { ...common, 200: response("Session", session) },
      },
    },
    "/auth/logout": {
      post: {
        summary: "Revoke current session",
        parameters: [csrf],
        responses: { ...common, 204: response("Signed out") },
      },
    },
    "/campaigns": {
      get: {
        summary: "Search private campaigns by title",
        parameters: [
          {
            name: "q",
            in: "query",
            schema: { type: "string", maxLength: 200 },
          },
          {
            name: "limit",
            in: "query",
            schema: { type: "integer", default: 30, minimum: 1, maximum: 100 },
          },
          {
            name: "offset",
            in: "query",
            schema: { type: "integer", minimum: 0, default: 0 },
          },
        ],
        responses: {
          ...common,
          200: response("Campaign page", {
            type: "object",
            properties: {
              items: { type: "array", items: ref("Campaign") },
              total: { type: "integer" },
            },
          }),
        },
      },
    },
    "/campaigns/generate": {
      post: mutation(
        "Generate and persist a plan (20 attempts per account per UTC day)",
        ref("Brief"),
        {
          201: response("Saved campaign", ref("Campaign")),
          409: error("Generation already in progress"),
          502: error("Provider failure or invalid response"),
          503: error("Generation is not configured"),
        },
      ),
    },
    "/campaigns/import": {
      post: mutation("Validate and import a campaign plan", ref("Import"), {
        201: response("Saved campaign", ref("Campaign")),
      }),
    },
    "/campaigns/{id}": {
      parameters: [id],
      get: {
        summary: "Read an owned campaign",
        responses: {
          ...common,
          200: response("Campaign", ref("Campaign")),
          404: error("Not found or not owned"),
        },
      },
      patch: mutation(
        "Save title, stage and review notes using optimistic concurrency",
        ref("Update"),
        {
          200: response("Updated campaign", ref("Campaign")),
          404: error("Not found or not owned"),
          409: error("Version conflict"),
        },
      ),
      delete: {
        summary: "Permanently delete an owned campaign",
        parameters: [
          csrf,
          {
            name: "If-Match",
            in: "header",
            required: true,
            schema: { type: "integer", minimum: 1 },
            description: "Current campaign version as an unquoted integer.",
          },
        ],
        responses: {
          ...common,
          204: response("Deleted"),
          404: error("Not found or not owned"),
          409: error("Version conflict"),
        },
      },
    },
  },
};
writeFileSync(
  new URL("../spec/openapi.json", import.meta.url),
  JSON.stringify(doc, null, 2) + "\n",
);
