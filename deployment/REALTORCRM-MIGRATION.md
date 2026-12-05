# Deployment ownership rules

The marketing site serves from `public_html/real-estate-crm/`. The RealtorCRM
application serves from `public_html/realtorcrm/`; this application location is
unchanged. The migration is complete.

- Never mirror or upload the marketing website across the `realtorcrm/`
  directory.
- Keep the website and CRM deployments separate.
- Do not change document roots, DNS, SSL or Supabase settings for the website.
