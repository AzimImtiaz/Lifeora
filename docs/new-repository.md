# Moving to a new private repository

The new repository is called **LIFEORA** and is private. The old one, its `main` branch and its pull request stay as they are.

1. On GitHub, create an empty **private** repository named `LIFEORA`, without a README, licence or `.gitignore`.
2. In the prepared copy, connect it and push:

   ```
   git remote add origin https://github.com/<owner>/LIFEORA.git
   git push -u origin main
   ```

3. Under **Settings > Secrets and variables > Actions > Variables**, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for the Android build. Add no secret key.
4. Under **Settings > Branches**, protect `main` and require the **CI** check, if your plan offers this for private repositories.

The copy keeps the whole history, so it shows who changed what and when. The Supabase project does not need to change.
