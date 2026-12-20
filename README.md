# GeoJSON Delivery Studio

Review GeoJSON collections, inspect coordinate and ring findings, estimate line lengths and polygon areas, test geofences and export delivery evidence. The free browser preview processes one document locally.

## API and MCP

Visit https://geojson-delivery-studio.pages.dev/ or connect to https://geojson-delivery-studio.pages.dev/mcp .

POST JSON to /v1/preview for one document or /v1/pack for up to twelve documents. Example

```json
{"documents":[{"name":"zone","geojson":{"type":"Polygon","coordinates":[[[0,0],[1,0],[1,1],[0,1],[0,0]]]}}],"repairRings":true,"points":[[0.5,0.5]]}
```

The ZIP includes report.json and inventory.csv. Set repairRings to true for separate repaired copies. Optional points produce geofences.json for polygon-only documents with no findings. Boundary matches are reported separately. The MCP tools also support individual inspection, ring repair, geofence testing and verified LoaF visual evidence.

Checks cover selected RFC 7946 structure, coordinate ranges, ring closure and winding. They do not validate all topology, self-intersections, overlap or geographic edge cases. Antimeridian crossings require review. Lengths and areas are spherical estimates. Review all repairs before use. Input is limited to 500 features and 20,000 positions per document, and 6 MiB per request.

## Payments

POST /v1/pack requests 30 USDC on Base through x402. GET /payments lists manual payment destinations. Manual fulfillment requires arrangement. Stripe checkout requires the STUDIO_STRIPE_SECRET_KEY secret and otherwise returns 503. Provider fees and usage charges may apply.

## Development

Run `npm ci`, `npm test` and `npm run build:pages`. Deploy with `npx wrangler pages deploy pages --project-name geojson-delivery-studio --branch main`. MIT licensed. See THIRD_PARTY_NOTICES.md for attribution.

A standalone Worker configuration is available in wrangler.worker.toml. After building the browser bundle, run `npx wrangler deploy --config wrangler.worker.toml` if the account has a free Worker slot. The production Pages deployment also runs the MCP server in the Cloudflare Workers runtime.
