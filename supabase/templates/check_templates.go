// Renders the auth email templates the way Supabase Auth does, and checks the result. CI runs it:
//
//	go run supabase/templates/check_templates.go
//
// With -out <folder> it also writes the English, Latvian and Russian emails and their subjects
// there, for previews (scripts/email-previews.ts).
//
// Supabase Auth parses the subject and the body with Go's html/template, without a missingkey
// option, and executes both with the same data; .Data is the account's user metadata. A template
// that fails while rendering sends no email at all, and a sign-up is rolled back, so every case
// below must render: riders can put anything in their own metadata. Standard library only.
package main

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"flag"
	"fmt"
	"html/template"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
)

type metadataCase struct {
	name string
	data map[string]any
	// The language the email must be in.
	want string
}

var cases = []metadataCase{
	{"en", map[string]any{"language": "en"}, "en"},
	{"lv", map[string]any{"language": "lv"}, "lv"},
	{"ru", map[string]any{"language": "ru"}, "ru"},
	{"no language yet", map[string]any{"full_name": "Google rider"}, "en"},
	{"empty metadata", map[string]any{}, "en"},
	{"no metadata", nil, "en"},
	{"a language we don't offer", map[string]any{"language": "de"}, "en"},
	{"a number", map[string]any{"language": 7.0}, "en"},
	{"an object", map[string]any{"language": map[string]any{"ru": true}}, "en"},
	{"markup", map[string]any{"language": `<b>ru</b>`}, "en"},
}

// In the order of the dashboard. The layout of the first is the reference for the others.
var kinds = []string{"magic_link", "confirmation", "recovery"}

const (
	token   = "123456"
	brand   = "RoadKin"
	logoURL = "https://johnnybravo72.github.io/roadkin/email/roadkin-logo.png"
	// Where GitHub Pages gets it from (vite copies public/ into the site).
	logoFile = "public/email/roadkin-logo.png"
	doctype  = "<!DOCTYPE html>"
)

var (
	htmlLang = regexp.MustCompile(`<html lang="([^"]*)"`)
	cyrillic = regexp.MustCompile(`\p{Cyrillic}`)
	letter   = regexp.MustCompile(`\p{L}`)
	// A colour in CSS or an attribute; "&#847;" is a character, not a colour.
	hexColour = regexp.MustCompile(`(?:^|[^&])#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b`)
	tokenHex  = regexp.MustCompile(`--[a-z0-9-]+:\s*#([0-9a-fA-F]{6})\b`)
	// Nothing an email client would block or fetch besides the logo.
	forbidden = regexp.MustCompile(`(?i)<script|<link|<iframe|<form|@import|@font-face|url\(|javascript:`)
	imgTag    = regexp.MustCompile(`<img\s[^>]*>`)
	attribute = regexp.MustCompile(`([a-z-]+)="([^"]*)"`)
	styleTag  = regexp.MustCompile(`(?s)<style>.*?</style>`)
	textRun   = regexp.MustCompile(`>([^<]+)<`)
	entity    = regexp.MustCompile(`&#?[a-zA-Z0-9]+;`)
	// "subject": "..." in supabase/config.jsonc, one per template.
	subjectLine = regexp.MustCompile(`"(confirmation|magic_link|recovery)":\s*\{\s*"subject":\s*("(?:[^"\\]|\\.)*")`)
)

func render(name, source string, metadata map[string]any) (string, error) {
	tpl, err := template.New(name).Parse(source)
	if err != nil {
		return "", fmt.Errorf("parse: %w", err)
	}
	var out bytes.Buffer
	data := map[string]any{
		"SiteURL": "https://example.test/roadkin/",
		"Email":   "rider@road.lv",
		"Token":   token,
		"Data":    metadata,
	}
	if err := tpl.Execute(&out, data); err != nil {
		return "", fmt.Errorf("render: %w", err)
	}
	return out.String(), nil
}

// The visible texts of an email, apart from the brand and the code, which every language shares.
func texts(body string) []string {
	var runs []string
	for _, m := range textRun.FindAllStringSubmatch(styleTag.ReplaceAllString(body, ""), -1) {
		run := strings.TrimSpace(entity.ReplaceAllString(m[1], ""))
		if letter.MatchString(run) && run != brand && run != token {
			runs = append(runs, run)
		}
	}
	return runs
}

func main() {
	outDir := flag.String("out", "", "also write the English, Latvian and Russian emails and subjects to this folder")
	flag.Parse()

	var problems []string
	fail := func(format string, args ...any) { problems = append(problems, fmt.Sprintf(format, args...)) }
	read := func(path string) string {
		content, err := os.ReadFile(path)
		if err != nil {
			fmt.Println(err)
			os.Exit(1)
		}
		return string(content)
	}

	subjects := map[string]string{}
	for _, match := range subjectLine.FindAllStringSubmatch(read("supabase/config.jsonc"), -1) {
		var subject string
		if err := json.Unmarshal([]byte(match[2]), &subject); err != nil {
			fail("config.jsonc %s subject: %v", match[1], err)
			continue
		}
		subjects[match[1]] = subject
	}

	colours := map[string]bool{}
	for _, m := range tokenHex.FindAllStringSubmatch(read("src/styles/tokens.css"), -1) {
		colours[strings.ToLower(m[1])] = true
	}

	logo := []byte(read(logoFile))
	if len(logo) < 24 || string(logo[1:4]) != "PNG" {
		fail("%s is not a PNG", logoFile)
		logo = make([]byte, 24)
	}
	logoW, logoH := int(binary.BigEndian.Uint32(logo[16:20])), int(binary.BigEndian.Uint32(logo[20:24]))

	previews := map[string]string{}
	var layout string
	for _, kind := range kinds {
		path := "supabase/templates/" + kind + ".html"
		source := read(path)

		if strings.Contains(source, "ConfirmationURL") {
			fail("%s: emails carry a code, never a link", path)
		}
		if m := forbidden.FindString(source); m != "" {
			fail("%s: %q has no place in an email (no scripts, web fonts or other downloads)", path, m)
		}
		for _, m := range hexColour.FindAllStringSubmatch(source, -1) {
			if !colours[strings.ToLower(m[1])] {
				fail("%s: #%s is not a colour in src/styles/tokens.css", path, m[1])
			}
		}
		imgs := imgTag.FindAllString(source, -1)
		if len(imgs) != 1 {
			fail("%s: %d pictures, want only the logo", path, len(imgs))
		}
		for _, img := range imgs {
			attrs := map[string]string{}
			for _, a := range attribute.FindAllStringSubmatch(img, -1) {
				attrs[a[1]] = a[2]
			}
			if attrs["src"] != logoURL {
				fail("%s: the logo comes from %q, want %q", path, attrs["src"], logoURL)
			}
			if attrs["alt"] != brand {
				fail("%s: the logo's alt text is %q, want %q (shown when pictures are blocked)", path, attrs["alt"], brand)
			}
			var w, h int
			fmt.Sscan(attrs["width"], &w)
			fmt.Sscan(attrs["height"], &h)
			if w == 0 || h == 0 || w*logoH != h*logoW {
				fail("%s: the logo is shown at %s×%s, not in the proportions of %s (%d×%d)", path, attrs["width"], attrs["height"], logoFile, logoW, logoH)
			}
		}
		_, markup, ok := strings.Cut(source, doctype)
		if !ok {
			fail("%s: no %s after the texts", path, doctype)
		} else if layout == "" {
			layout = markup
		} else if markup != layout {
			fail("%s: the layout after the texts differs from %s.html; keep the three the same", path, kinds[0])
		}

		subject, hasSubject := subjects[kind]
		if !hasSubject {
			fail("config.jsonc: no subject for %s", kind)
		}

		bodies := map[string]string{}
		titles := map[string]string{}
		for _, c := range cases {
			body, err := render(kind, source, c.data)
			if err != nil {
				fail("%s, %s: %v", path, c.name, err)
				continue
			}
			if m := htmlLang.FindStringSubmatch(body); m == nil || m[1] != c.want {
				fail("%s, %s: <html lang> is %v, want %q", path, c.name, m, c.want)
			}
			if n := strings.Count(body, token); n != 1 {
				fail("%s, %s: the code appears %d times, want once", path, c.name, n)
			}
			if (c.want == "ru") != cyrillic.MatchString(body) {
				fail("%s, %s: Cyrillic letters only belong in the Russian email", path, c.name)
			}
			if c.name == c.want {
				bodies[c.want] = body
			} else if body != bodies[c.want] {
				fail("%s, %s: differs from the %s email", path, c.name, c.want)
			}

			if !hasSubject {
				continue
			}
			title, err := render(kind+" subject", subject, c.data)
			if err != nil {
				fail("%s subject, %s: %v", kind, c.name, err)
				continue
			}
			if !strings.HasPrefix(title, token+" ") {
				fail("%s subject, %s: %q must start with the code", kind, c.name, title)
			}
			if strings.Contains(title, " · ") || (c.want == "ru") != cyrillic.MatchString(title) {
				fail("%s subject, %s: %q is not only in %s", kind, c.name, title, c.want)
			}
			if c.name == c.want {
				titles[c.want] = title
			} else if title != titles[c.want] {
				fail("%s subject, %s: %q differs from the %s subject", kind, c.name, title, c.want)
			}
		}

		// A text left out of the Latvian or Russian texts would show in English.
		english := texts(bodies["en"])
		for _, lang := range []string{"lv", "ru"} {
			for _, run := range texts(bodies[lang]) {
				if slices.Contains(english, run) {
					fail("%s, %s: %q is the English text", path, lang, run)
				}
			}
			if titles[lang] == titles["en"] {
				fail("%s subject, %s: the English subject", kind, lang)
			}
		}

		for lang, body := range bodies {
			previews[kind+"-"+lang+".html"] = body
			previews[kind+"-"+lang+".subject.txt"] = titles[lang]
		}
	}

	if len(problems) > 0 {
		for _, p := range problems {
			fmt.Println("FAIL", p)
		}
		os.Exit(1)
	}
	if *outDir != "" {
		if err := os.MkdirAll(*outDir, 0o755); err != nil {
			fmt.Println(err)
			os.Exit(1)
		}
		for name, content := range previews {
			if err := os.WriteFile(filepath.Join(*outDir, name), []byte(content), 0o644); err != nil {
				fmt.Println(err)
				os.Exit(1)
			}
		}
		fmt.Printf("Wrote %d files to %s.\n", len(previews), *outDir)
	}
	fmt.Printf("Email templates: %d templates × %d metadata cases render as expected.\n", len(kinds), len(cases))
}
