// Retain the earlier command after the public-page component replacement.
if (process.argv.includes("--preview")) process.argv.push("--brand-assets");
await import("./check-public.mjs");
