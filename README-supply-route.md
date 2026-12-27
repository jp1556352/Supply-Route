# Supply Route

A lightweight 50-day trading game for **TradeFloorGames Tier 2**. It adds route planning, vehicle upgrades and company finances to the trading loop of Corner Shop Sprint while keeping the scope smaller than VentureEmpire.

## Run

Open `supply-route.html` directly in a browser. No install, build step, or server is required. For a local HTTP preview, run `python -m http.server 8000` from the repository root and open `http://localhost:8000/supply-route.html`.

For GitHub Pages, select **Settings → Pages → Deploy from a branch**, then choose `main` and `/ (root)`. Open [Supply Route](https://jp1556352.github.io/Supply-Route/). The root landing page redirects to `supply-route.html`, which also works directly. The page uses relative script paths and works under the repository subdirectory.

## Play

Start in Millbrook with £500 and 20 crates of capacity. Buy goods where they are cheap, select a connected route, review its travel time and fuel cost, and sell where prices are higher. Millbrook supplies produce, Harborport supplies textiles, Oakfield supplies hardware, and Ironridge supplies electronics. Each specialist also pays extra for another good. Marketown connects all four towns and hosts the upgrade shop.

The market offers instant +1, +5, and Max trades. Prices vary slightly by day. Events rotate every three days between festivals, roadworks, cheap diesel, and local surpluses. Festivals raise local selling prices by 40%, roadworks add a day to one route, cheap diesel cuts fuel costs by 30%, and surpluses cut local buying prices by 25%.

At Marketown, Cargo Rack adds 15, 20, then 25 crates for £250, £600, and £1,200. Fuel Saver reduces fuel costs to 0.85×, 0.70×, then 0.55× for £200, £500, and £1,000. Turbo Van costs £800 and removes one day from base two-day routes. Fuel payments are capped at available cash. The run ends on arrival at day 50, with a summary and a Play Again button.

Use Dispatch to trade and watch the van travel. The van tracker previews the selected route and shows journey progress. Vehicle shows your upgrades and a cargo bay with one box per crate and outlined spaces for unused capacity. Finance displays net worth, cash flow, a transaction ledger and working-capital loans. Credit is limited to £2,000 outstanding when borrowing. Interest accrues at 0.5% per travel day, compounded daily. Repay from available cash in Finance.

## Player profiles

Player login creates or opens a profile in the current browser. Signed-in runs save automatically to local browser storage using a passphrase-derived encryption key. Guest runs are temporary. Profiles do not sync between devices or browsers, and there is no passphrase recovery. Clearing site data deletes local profiles. Use a unique passphrase and keep browser storage enabled. Web Crypto requires HTTPS or a supported local context.

## Engine

`src/gameEngine.js` contains deterministic pricing, events, trading, and travel. Classic scripts expose `window.SupplyRouteEngine`; CommonJS consumers can use `require('./src/gameEngine.js')`. Node ESM consumers can import the named functions from the same file. In browser modules, import the file for its side effect and use the window global.

Actions mutate the supplied state and return `{ ok: true, ... }` or `{ ok: false, error }`. Use `createInitialState()` or `resetGame()` to start a run. Use `serializeState()` and `restoreState()` to preserve cargo costs and finance records. Total profit is realised sale revenue minus acquisition cost, excluding fuel and upgrades. Best trade is the largest profit from a single sale.

Run the engine tests with `node --test tests/*.test.cjs`.
