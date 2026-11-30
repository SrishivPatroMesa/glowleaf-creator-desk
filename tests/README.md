Run from the repo root (needs Deno and tsx):

    npx tsx tests/engine.test.ts        # 20 fee/flow rule tests
    cd tests/e2e && SUPABASE_URL=x SUPABASE_SERVICE_ROLE_KEY=x \
      deno run --no-lock --allow-env --allow-write --import-map=import_map.json run.ts   # 8-creator end-to-end run
