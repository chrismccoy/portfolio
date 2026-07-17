# Portfolio

This is a web app for showing off projects, with a private admin panel for managing them. Visitors can browse projects by category or tag, look through screenshots, download project files, and send a message through a contact form. The site owner controls projects, page text, email delivery, search engine settings, and maintenance mode from the admin panel without editing any code.

## Managing Projects

- Add a project with a name, a short tagline, a longer description, a thumbnail image, and a downloadable file.
- Write the description in Markdown, or fill it from an uploaded .md file of up to 3 MB.
- Asks before replacing an existing description with an uploaded file.
- Clear the whole description with one button.
- See a preview of a new thumbnail image before saving.
- Upload up to 10 screenshots at a time for a project's gallery.
- Remove individual screenshots when editing a project.
- Add tags as removable chips by typing a comma or pressing Enter.
- Assign each project to a category, or leave it uncategorized.
- Add optional website and live demo links that appear as buttons on the project page.
- Add a short note that appears on the project's card.
- Mark a project as featured to pin it to the top of the grid with a Featured badge.
- Mark a project as private so it is hidden from listings, category pages, tag pages, and the sitemap, but still reachable by its direct link.
- Edit any project while keeping its current image and file when no new one is chosen.
- New projects appear first in the display order.
- Add or delete projects from a terminal command, with step by step prompts when no details are given.

## Browsing Projects

- Projects appear as a grid of cards showing a thumbnail, name, category, note, and up to four tags.
- Featured projects are always listed before the rest.
- Projects without an image show the site's default thumbnail, and broken images fall back to a placeholder.
- An optional filter bar above the grid lets visitors narrow projects by category, turned off by default.
- Each category has its own page with a matching heading and a breadcrumb trail.
- Each tag has its own page listing every public project with that tag.
- Long lists are split into pages with numbered, previous, and next buttons.
- Asking for a page number past the end sends visitors to the last page instead.
- Empty pages show a friendly message, with a link back to all projects on empty category pages.
- A scroll to top button appears after scrolling down.
- Missing pages show a clear "Page not found" screen with a link home.

## Search Engines and Sharing

- Every page gets its own title, description, and preview details for search results and shared links.
- Upload or remove a social share image used when a page has no image of its own.
- Project pages use their own thumbnail as their share image.
- Set the site's public web address, a default description, and a Twitter or X handle.
- A "discourage search engines" switch asks search engines not to list the site before launch.
- A sitemap is built automatically from public projects, categories, and tags.
- Search engines are told to stay out of the admin area.
- Breadcrumbs and project details are described in a format search engines understand.
- Private projects and filtered browsing pages are marked so search engines do not list them.

## Security and Sign In

- The admin area is protected by a username and password sign in.
- Admins stay signed in for 24 hours by default, and the length can be changed.
- Sign out from any admin page.
- Change the admin username or password from Settings after confirming the current password.
- Changing the username or password signs out every other session.
- New passwords must be at least 8 characters and typed twice to match.
- Passwords are stored in scrambled form rather than as plain text.
- Repeated failed sign in attempts are blocked for a while, 5 tries per 15 minutes by default.
- Optionally limit the admin area to a list of approved internet addresses and ranges, turned off by default. See Limiting the Admin Area by IP Address below.
- Admin changes are accepted only from the admin pages themselves, so another website cannot make them on an admin's behalf.
- Uploaded images must be PNG, JPEG, GIF, WebP or AVIF files, up to 20 MB by default.
- Project and download links must start with http:// or https://.
- Project descriptions are cleaned of unsafe content before they are shown.
- The server refuses to start without a session secret.

## Limiting the Admin Area by IP Address

Set `ADMIN_ALLOWED_IPS` to a comma-separated list of IPv4 or IPv6 addresses and ranges to restrict the admin sign in, sign out, dashboard, settings, admin actions, and admin scripts to those addresses. Anyone else gets an "Access denied" page, and admin actions answer with an error. The rest of the site stays public. Leave it unset to allow everyone.

```
ADMIN_ALLOWED_IPS=203.0.113.4, 192.168.1.0/24, 2001:db8::/32, ::1, 127.0.0.1
```

`TRUST_PROXY` must also be set when you use a list, otherwise the app only sees the proxy's address and refuses to start. The production default of `TRUST_PROXY` does not count; set it yourself, for example `TRUST_PROXY=1` behind one reverse proxy. This is only safe behind a proxy that overwrites `X-Forwarded-For` rather than passing the visitor's own value through. If the proxy does not, visitors can fake an allowed address.

To reach the admin area through an SSH tunnel, add `127.0.0.1, ::1` to the list.

## Contact and Email

- A contact page lets visitors send a message with their name, email address, and message.
- The form checks each field before sending and shows an error under the field that needs fixing.
- Messages arrive by email at the site owner's address, and replying goes straight to the visitor.
- Visitors can send only a limited number of messages in a short time, 5 per 15 minutes by default.
- Customize the contact page's small heading, main heading, highlighted word, and subtitle.
- Set the name and address that outgoing emails come from.
- Choose to send email through the server's own mail program or an outside email server, which needs an account with an email provider.
- The dashboard shows a warning with a link to Settings when email is not set up yet.
- Send a test email from a terminal command to confirm delivery works.
- The server's own mail program can only be chosen from standard locations, plus one the server operator may add.

## Admin Dashboard

- See all projects in a list with their name, category, featured status, and tagline.
- Search projects by name or ID.
- Filter the list by category, including uncategorized projects.
- Drag and drop rows to change the order projects appear on the site, saved automatically.
- Reordering is paused while a search or filter is active.
- Delete a project after a quick confirmation, which also removes its screenshots.
- Long lists are split into pages with a page count and total number of projects.
- Short confirmation messages appear after saving, deleting, or reordering.
- A "View site" link opens the public site in a new tab.

## Project Pages

- Each project page shows its name, tagline, category, and tags as clickable links.
- Descriptions are displayed with formatting such as headings, lists, tables, code, and links that open in a new tab.
- Visit Website and Live Demo buttons appear when those links are set.
- A Download button lets visitors download the project's attached file.
- Screenshots appear in a numbered gallery that opens in a full screen viewer.
- The viewer supports next and previous buttons, arrow keys, Escape to close, and a strip of thumbnails.
- The viewer shows which image is open, such as 2 of 5, and has a Save button for the current image.
- A breadcrumb trail shows where the project sits on the site.

## Site Settings

- Change the site title, home link text and address, contact link address, and footer domain.
- Edit the home page badge, heading, highlighted word, and subtitle.
- Edit the header link label and the footer rights text, with the year updating automatically.
- Choose how many projects show per page on the public site and in the admin list.
- Upload or remove a default thumbnail used for projects without an image.
- Optionally create smaller gallery thumbnails for faster loading, turned off by default and needing an optional image add-on installed.
- Settings are grouped into tabs, and changes take effect right away without a restart.

## Categories

- Add new categories by name.
- Rename a category in place, pressing Enter to save or Escape to cancel.
- Delete a category after confirming, which leaves its projects uncategorized.
- See how many projects are in each category.
- Categories with no public projects are left out of the visitor filter bar.

## Maintenance Mode

- Turn on maintenance mode to show visitors a "We'll be right back" page instead of the site.
- A signed in admin can still browse the live site, and the admin area stays open.
- Customize the maintenance page's brand line, heading, and message.
- Search engines are told the closure is temporary.

## Tests

- Run `npm test` to check the site's behavior: sign in, admin changes, uploads, public pages, the command-line tools, and the browser scripts.
- The tests use their own temporary database and never send email.
