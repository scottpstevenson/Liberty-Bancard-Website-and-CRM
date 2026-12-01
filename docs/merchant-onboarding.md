# Merchant signup and payments

## Staff-assisted Payarc onboarding

1. Send the business the Liberty merchant application at `/merchant-application`. Use the prefilled link from the deal when applicable. Review the submitted application and confirm pricing and equipment.
2. Open **Processor Boarding → Staff-assisted Payarc application**. Search Payarc Apply Wizard for the same business before creating a case. Use the hosted Payarc flow to request the signature and track underwriting. Record the Payarc case reference in the Liberty deal notes. Use the hosted path or the CRM's processor submission for a given case.
3. When Payarc confirms approval, record the assigned MID through Liberty’s MID Registry and move the onboarding deal through the existing approvals and go-live stages. **Merchant portal access** in Onboarding shows the latest recorded invitation and whether the merchant has set up their Liberty login. Admins and managers can send an invitation or renew one for a merchant who has yet to activate.
4. Have the merchant activate their Liberty login, confirm onboarding, and open the **Payments** tab. Payarc handles payment tools and actual processor records. The shop's own business software remains the place for repair orders and other operating records.

Merchant applications, signatures and portal invitations follow the existing review and sending controls. Staff can complete the hosted process while the automated Payarc path is undergoing acceptance testing.

## Staff-only portal activation test

In Onboarding, an administrator can create and copy a private test invitation. Open it in a private browser window, set a test password, and wait for the Merchant Portal. The invitation expires after 30 minutes and can be used once. Each administrator has their own test login, with no customer profile or application. The Onboarding card reports activation. Use **Close test access** to revoke the link and end test sessions when finished.

## Co-branded Payarc dashboard

The public Account sign in page and the Merchant Portal share `/merchant-payments`. It opens Payarc's published sign-in by default.

After Payarc provisions co-branding and confirms the Liberty DNS records, set the server environment variable `PAYARC_CO_BRANDED_DASHBOARD_URL` to the exact HTTPS sign-in URL Payarc provides on `payments.libertybancard.com` or `www.payments.libertybancard.com`. Use Payarc's supplied path. The route falls back to Payarc's published sign-in when that setting is absent or invalid.

Use a staff-authorized test merchant to verify that both entry points reach the provisioned sign-in, that Liberty sends the portal invitation to the intended owner, and that the owner can activate and see only their account. Confirm that Payarc shows the correct merchant account, then verify payments and settlement with approved test evidence. Payarc provisions the dashboard and associated credentials.

[Payarc co-branding guidelines](https://support.payarc.com/hc/en-us/articles/34350512529559-White-Labeling-Guidelines-for-Partners) · [Payarc Apply Wizard guide](https://support.payarc.com/hc/en-us/articles/34421783900567--Partner-Hub-Apply-User-Guide)
