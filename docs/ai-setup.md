# AI draft note with IBM Granite

Optional. Without a key the app works as before and the card says drafting is switched off.

## What it does
In **Control Room**, *Write draft with AI* sends the figures on screen (rain, blockage, counts, zone and drain ids) to
our server. The server adds the street and facility names, asks IBM Granite to word a short note, checks it and returns it.

* Shown only if every number in the text is in the facts sent, and it does not mention evacuation. One retry, then no draft.
* **Not** checked automatically: names, wording, and numbers written as words. The officer must read it.
* It is labelled as AI-written, and it changes no score, map or action list.
* English only. The app sends no names of people, field reports or anything typed by the user.

## Set it up (your own account)
1. Sign up at https://dataplatform.cloud.ibm.com/registration/stepone?context=wx and choose **Dallas** (or Frankfurt):
   the Granite model is hosted only in those two. IBM asks for a card to verify identity; *Lite* plans are not charged.
2. Open the **sandbox** project made for you (menu, *Projects*, *All projects*), or create one.
3. Link the service: project, *Manage*, *Services and integrations*, *Associate Service*, pick *watsonx.ai Runtime*.
4. Copy the **Project ID** (*Manage*, *General*, *Details*).
5. Create an **API key** (menu, *Administration*, *Access (IAM)*, *API keys*, *Create*). It is shown only once.
   The Lite plan lists 300,000 model tokens a month.
6. In the repository root make a file called `.env` (git ignores it) with:

   ```
   WATSONX_API_KEY=your key
   WATSONX_PROJECT_ID=your project id
   WATSONX_URL=https://us-south.ml.cloud.ibm.com
   ```
   Use the URL of your region. Never put the key in the frontend, in a chat or in git.
7. Test it: `python backend/check_ai.py`
8. Run the server (`cd backend`, then `python -m uvicorn main:app`) and the web app (`cd frontend`, then `npm run dev`).

For the deployed site, set the same three variables on the API server (Render dashboard) and build the web app with `VITE_API_URL`.

## Problems
| Message | Likely cause |
|---|---|
| HTTP 400 or 401 | Wrong or deleted API key |
| HTTP 403 | The key's account has no access to the project |
| HTTP 404 | Region URL, project ID or model ID do not match |
| HTTP 429 | Free allowance or rate limit used up |

The model is `ibm/granite-4-h-small` (change with `WATSONX_MODEL_ID`). IBM retires models from time to time; check their
model list if the test fails with 404.
