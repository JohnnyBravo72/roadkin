// Renders the auth email templates the way Supabase Auth does, and checks the result. CI runs it:
//
//	go run supabase/templates/check_templates.go
//
// Supabase Auth parses the subject and the body with Go's html/template, without a missingkey
// option, and executes both with the same data; .Data is the account's user metadata. A template
// that fails while rendering sends no email at all, and a sign-up is rolled back, so every case
// below must render: riders can put anything in their own metadata. Standard library only.
package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"html/template"
	"os"
	"regexp"
	"strings"
)

var languages = []string{"en", "lv", "ru"}

type metadataCase struct {
	name string
	data map[string]any
	// The language blocks the email must show, in order.
	want []string
}

var cases = []metadataCase{
	{"ru", map[string]any{"language": "ru"}, []string{"ru"}},
	{"lv", map[string]any{"language": "lv"}, []string{"lv"}},
	{"en", map[string]any{"language": "en"}, []string{"en"}},
	{"no language yet", map[string]any{"full_name": "Google rider"}, languages},
	{"empty metadata", map[string]any{}, languages},
	{"no metadata", nil, languages},
	{"a language we don't offer", map[string]any{"language": "de"}, languages},
	{"a number", map[string]any{"language": 7.0}, languages},
	{"an object", map[string]any{"language": map[string]any{"ru": true}}, languages},
	{"markup", map[string]any{"language": `<b>ru</b>`}, languages},
}

var files = map[string]string{
	"confirmation": "supabase/templates/confirmation.html",
	"magic_link":   "supabase/templates/magic_link.html",
	"recovery":     "supabase/templates/recovery.html",
}

const token = "123456"

var (
	langBlock = regexp.MustCompile(`<div lang="([a-z]+)">`)
	cyrillic  = regexp.MustCompile(`\p{Cyrillic}`)
	// "subject": "..." in supabase/config.jsonc, one per template, in file order.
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

func main() {
	var problems []string
	fail := func(format string, args ...any) { problems = append(problems, fmt.Sprintf(format, args...)) }

	config, err := os.ReadFile("supabase/config.jsonc")
	if err != nil {
		fmt.Println(err)
		os.Exit(1)
	}
	subjects := map[string]string{}
	for _, match := range subjectLine.FindAllStringSubmatch(string(config), -1) {
		var subject string
		if err := json.Unmarshal([]byte(match[2]), &subject); err != nil {
			fail("config.jsonc %s subject: %v", match[1], err)
			continue
		}
		subjects[match[1]] = subject
	}

	for kind, path := range files {
		source, err := os.ReadFile(path)
		if err != nil {
			fail("%s: %v", path, err)
			continue
		}
		if strings.Contains(string(source), "ConfirmationURL") {
			fail("%s: emails carry a code, never a link", path)
		}
		subject, ok := subjects[kind]
		if !ok {
			fail("config.jsonc: no subject for %s", kind)
		}

		for _, c := range cases {
			body, err := render(kind, string(source), c.data)
			if err != nil {
				fail("%s, %s: %v", path, c.name, err)
				continue
			}
			var shown []string
			for _, m := range langBlock.FindAllStringSubmatch(body, -1) {
				shown = append(shown, m[1])
			}
			if strings.Join(shown, ",") != strings.Join(c.want, ",") {
				fail("%s, %s: shows %v, want %v", path, c.name, shown, c.want)
			}
			if n := strings.Count(body, token); n != len(c.want) {
				fail("%s, %s: the code appears %d times, want %d", path, c.name, n, len(c.want))
			}

			if !ok {
				continue
			}
			title, err := render(kind+" subject", subject, c.data)
			if err != nil {
				fail("%s subject, %s: %v", kind, c.name, err)
				continue
			}
			parts := strings.Split(title, " · ")
			if len(parts) != len(c.want) {
				fail("%s subject, %s: %q has %d languages, want %d", kind, c.name, title, len(parts), len(c.want))
				continue
			}
			for i, lang := range c.want {
				if (lang == "ru") != cyrillic.MatchString(parts[i]) {
					fail("%s subject, %s: %q is not in %s", kind, c.name, parts[i], lang)
				}
			}
		}
	}

	if len(problems) > 0 {
		for _, p := range problems {
			fmt.Println("FAIL", p)
		}
		os.Exit(1)
	}
	fmt.Printf("Email templates: %d templates × %d metadata cases render as expected.\n", len(files), len(cases))
}
