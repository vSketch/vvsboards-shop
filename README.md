# VVSBOARDS

Shop, admin panel and database in one small Node app.

| Part | Where |
|---|---|
| Web pages (front end) | `public/` |
| Data, sign-in, orders, payments (back end) | `server.js`, `src/` |
| Database and uploaded photos | Neon and Blob on Vercel, or `data/` on your computer |

## Put it online with Vercel

GitHub Pages only serves fixed files, so it can't run the database, sign-in or checkout. Vercel can, with a Postgres database and a Blob store for photos.

1. Put this folder in a **private** GitHub repository and connect it to the `vvsboards-shop` project in Vercel. Every push to `main` then updates the site.
2. In the project's **Storage** tab, connect a **Neon** Postgres database and a **public** Blob store.
3. In Settings, then Environment Variables, check `ADMIN_EMAILS` is right, and add `STRIPE_SECRET_KEY`. Start with the `sk_test_...` key.
4. **Email:** in Resend, add vvsboards.com under Domains and copy the DNS records it lists into Squarespace, next to the ones already there. Then add your Resend key as `RESEND_API_KEY`.
5. Redeploy so the new settings take effect.
6. Until email works, sign-in codes appear in the project's **Logs** tab in Vercel.
7. In Stripe, add a webhook to `https://YOUR-SITE/api/stripe/webhook` with `checkout.session.completed`, `checkout.session.expired` and `charge.refunded`. Put its signing secret in `STRIPE_WEBHOOK_SECRET` and redeploy.
8. Set `SITE_URL` to the `.vercel.app` address while you test. Place an order with card `4242 4242 4242 4242`.
9. In Settings, then Domains, add `vvsboards.com` and change the DNS records Vercel lists at your domain provider. Leave the mail (MX) records alone, or md@vvsboards.com stops working. Then set `SITE_URL=https://vvsboards.com`.
10. Swap in the live Stripe key and a live webhook secret, pointed at `https://vvsboards.com/api/stripe/webhook`, and redeploy.

Every setting is explained in `.env.example`.

The hero video is `public/images/hero.mp4`, and `hero.jpg` shows while it loads. Replace both to change it.

## Try it on your computer

You need Node 22 or newer.

```
npm install
cp .env.example .env
npm run dev
```

Open http://localhost:3000. The admin is at http://localhost:3000/admin.
You don't need a database: it uses a built-in one kept in `data/`.
Until email is set up, your sign-in code is printed in the terminal.
Until Stripe is set up, checkout places practice orders and takes no payment.

## Who can get into the admin

- Emails in `ADMIN_EMAILS` are owners. Change this in Vercel, then redeploy.
- Owners add other people from the **Team** tab. Sellers manage products and orders. Owners also manage the team and shop settings.
- Nobody has a password. People get a 6-digit code by email. Removing someone signs them out at once.

## Before you take real money

- Delete the sample products (Products tab). They can't be bought once a live Stripe key is set, and saving one turns it into a real product.
- Check the shipping price and write your real returns and privacy policies (Shop settings tab).
- Sales tax is off. Set it up in Stripe Tax, then set `STRIPE_TAX=true`.
- Refunds are made in the Stripe dashboard and show up here by themselves. Add returned stock back by hand.

## Tests

`npm test` checks sign-in, access, prices, stock and payment handling.
`node preview/build.js` rebuilds the click-through preview in `preview/dist`.
