# aidanlenahan.com

My personal site: about me, experience, projects, blog, tech help and contact. It's plain HTML, CSS and JavaScript,
served by GitHub Pages at [aidanlenahan.com](https://aidanlenahan.com).

## Run it locally

There's nothing to install or build. Serve the folder and open <http://localhost:8000>:

```sh
python3 -m http.server
```

Links leave out `.html` (`/contact`), which GitHub Pages handles but this server doesn't. Add `.html` to the address when
a page isn't found.

## Making changes

| Change | What to do |
|---|---|
| Projects | Edit `projects.json` in [projectroot](https://github.com/aidanlenahan/projectroot). A workflow copies it here and rebuilds the cards. Don't edit the cards in `projects.html` or `index.html` by hand. |
| Blog | Copy `blog/articles/article-template.html`, add the article to `blog/articles/index.json`, then run `python3 scripts/build-blog.py`. |
| Inline scripts | Run `python3 scripts/update-csp.py` after any change. Browsers block inline scripts whose hash isn't in the page's security policy. |
| Links | Run `python3 scripts/check-links.py`. It also runs on every push. |

The contact form has no server. It opens a draft in the visitor's email app.
