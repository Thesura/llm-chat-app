<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# PersoaLab

LLM studio connected to Gemini api. create your own personas (or use the pre created ones) to tailor and finetune the system prompts to your needs. Desinged and created using Google AI Studio as a prototype project to experiment with LLM integration into applications.

## Run Locally

**Prerequisites:**  Node.js, PostgreSQL


1. Install dependencies:
   `npm install`
2.   Install [PostgreSQL](https://www.postgresql.org/download/) and make sure its up and running.
3. Set the `GEMINI_API_KEY` and `PG*` PostgreSQL related secrets as required in [.env.local](.env.local) to your Gemini API key. Follow the example in [.env.example](.env.example)
4. Run the app:
   `npm run dev`
