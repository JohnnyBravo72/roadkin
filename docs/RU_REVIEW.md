# Russian texts to check

For a native Russian speaker. RoadKin is a phone app for motorcycle riders: they post rides others can join ("ride-outs"), do GPS quests, find rider-friendly stops and garages, and can call for help (SOS). "Kin" is the app's word for riders you know (like "friends").

The Russian was written by the developer, not a native speaker. Please check the texts below: is each one natural, correct and clear? Write your version in the last column, or "OK". Everything not listed here also deserves a quick read: all texts are in `src/i18n/ru.json`, and screenshots of every screen can be made on request. When the review is done, the developer updates `ru.json` and deletes this file.

## Already decided (no need to change)

- Informal «ты» everywhere, like the Latvian «tu».
- "Kin" stays in Latin letters and never takes a case ending; a Russian noun around it does: «{{name}} теперь в твоём списке Kin», «Удалить {{name}} из списка Kin».
- Terms: ride-out «Выезд», the Adventure tab «Туры», rider «райдер», @handle «ник», quests «Квесты».
- «Кто может меня найти», the confirmation word «УДАЛИТЬ», and in emails «Код действует 1 час. Никому его не сообщай.»

## Things to know while reading

- `{{name}}`, `{{email}}`, `{{date}}` and similar are filled in by the app. A name always comes in unchanged (nominative), so the texts try to keep `{{name}}` as the subject of the sentence. `{{date}}` comes out like «11 декабря».
- Russian past tense shows gender («забыл / забыла»), and the app doesn't know the rider's gender. The texts avoid it on purpose (for example «Не помнишь пароль?» instead of «Забыл пароль?»). If a sentence sounds unnatural because of that, please suggest a neutral alternative.
- Headings are shown in capital letters.

## Questions

| # | Where | English | Russian now | Question | Your version |
|---|---|---|---|---|---|
| 1 | Profile, privacy | Only you and your Kin see your profile | Твой профиль видят только ты и твои Kin | "Kin" as an unchanging plural: natural? | |
| 2 | Profile, privacy option | Me and my Kin | Я и мои Kin | Same question | |
| 3 | Profile, location option | My Kin | Мои Kin | Same question | |
| 4 | Intro, quests | …and challenge your Kin. Never for speed. | …и бросай вызов своим Kin. Никогда не на скорость. | "Never for speed" is a safety rule: is it clear that quests never reward speed? | |
| 5 | Kin screen intro | Kin are riders you know… | Kin — это райдеры, которых ты знаешь. Вы видите имя, фото и мотоцикл друг друга… | Reads well? | |
| 6 | Kin list, screen reader | Remove {{name}} from your Kin | Удалить {{name}} из списка Kin | Decided, but the name stays nominative («Удалить Анна…»). Acceptable for a screen-reader label? | |
| 7 | Kin list, message | {{name}} is no longer your Kin. | {{name}} больше не в твоём списке Kin. | Natural? | |
| 8 | Kin invite | Be my Kin on RoadKin: {{link}} Or type this code in Garage › Kin: {{code}} | Добавь меня в свой список Kin в RoadKin: {{link}} Или введи этот код в разделе Гараж › Kin: {{code}} | Sent to a friend in a chat: natural? | |
| 9 | Kin invite, done button | OK | Хорошо | Or «ОК», «Понятно»? | |
| 10 | Sign in | Forgot password? | Не помнишь пароль? | Gender-neutral on purpose: OK? | |
| 11 | Sign in | New rider? | Впервые в RoadKin? | Same | |
| 12 | Sign in, error | Signed up with Google? Continue with Google instead. | Аккаунт создан через Google? Тогда продолжи с Google. | | |
| 13 | Account | Signed in as {{email}} / Signed out. | Вход выполнен: {{email}} / Выход выполнен. | A bit formal? | |
| 14 | Everywhere | Email (field and text) | E-mail | Or «Эл. почта», «Почта»? | |
| 15 | Everywhere | Account | Аккаунт | Or «учётная запись»? | |
| 16 | Everywhere | Garages (motorcycle workshops) | Сервисы | Or «мастерские», «мотосервисы»? | |
| 17 | Sign in | Made for riders | Создано для мотоциклистов | From the prototype. Or «для райдеров»? | |
| 18 | Sign in, big heading | Find your road. Find your kin. | Найди свою дорогу. Найди своих — kin. | From the prototype: works? | |
| 19 | Intro | Ride together | Едем вместе | | |
| 20 | Intro | Riders nearby can ask to join. | Райдеры рядом могут попроситься с тобой. | | |
| 21 | Intro | Ride prepared | Всё для дороги | Gender-neutral on purpose («Будь готов» has gender) | |
| 22 | SOS | Hold to call for help | Удерживай, чтобы позвать на помощь | Safety text: clear? | |
| 23 | SOS, screen reader | SOS, get help | SOS, вызвать помощь | | |
| 24 | SOS | RoadKin adds help from riders and garages. It never replaces emergency services. | RoadKin добавляет помощь райдеров и сервисов, но никогда не заменяет экстренные службы. | Safety text: clear? | |
| 25 | Profile | For example: adventure tourer 1250 | Например: туристический эндуро 1250 | The usual Russian name for this kind of motorcycle? | |
| 26 | Profile | Range on a full tank | Запас хода на полном баке | | |
| 27 | Profile | Signed-in riders (who sees my profile) | Райдеры с аккаунтом | | |
| 28 | Profile, photo | Before it leaves your phone, we make it a 512 × 512 square and remove its location and camera details. | Ещё до отправки с телефона мы обрезаем фото до квадрата 512 × 512 и удаляем из него данные о месте съёмки и камере. | | |
| 29 | Delete account | anything else you've added to RoadKin | все остальные твои данные в RoadKin | | |
| 30 | Delete account | Capitals don't matter. | Регистр букв не важен. | Too technical? | |
| 31 | Screens not built yet | Placeholder · M2 | Скоро · M2 | | |
| 32 | Offline bar | You're offline | Нет сети | | |
| 33 | App update | A new version of RoadKin is ready. / Reload | Готова новая версия RoadKin. / Обновить | | |
| 34 | Screen reader | Main (menu) / Intro steps | Основное меню / Шаги знакомства | | |
| 35 | Email subjects (123456 is the code) | 123456 is your RoadKin sign-up code / … sign-in code / … password reset code | 123456 — твой код регистрации в RoadKin / 123456 — твой код для входа в RoadKin / 123456 — твой код для сброса пароля RoadKin | The code must come first (Gmail then offers "Copy code"). Natural? | |
| 36 | Email, every code | Didn't ask for this? Ignore this email. | Письмо пришло по ошибке? Просто не обращай на него внимания. | Gender-neutral on purpose («Не запрашивал код?» has gender) | |
| 37 | Email, password reset | Didn't ask for this? Ignore this email: your password stays the same. | Письмо пришло по ошибке? Просто не обращай на него внимания: пароль останется прежним. | | |
| 38 | Email footer | Made for riders / Sent automatically: this address was entered in RoadKin. | Создано для мотоциклистов / Отправлено автоматически: этот адрес ввели в RoadKin. | | |

The email texts live at the top of `supabase/templates/*.html` (the `ru` lines) and the subjects in `supabase/config.jsonc`; screenshots of every email are in `test-results/email-previews/` after `npm run email-previews` (see `supabase/templates/README.md`). After a change there, the developer also updates the Supabase dashboard.
