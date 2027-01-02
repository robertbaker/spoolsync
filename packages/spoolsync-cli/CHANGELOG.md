# Changelog

## [1.6.0](https://github.com/robertbaker/spoolsync/compare/spoolsync-cli-v1.5.0...spoolsync-cli-v1.6.0) (2027-01-02)

### Features

* **rollback:** add checkpoint failure handling and corresponding tests ([7474418](https://github.com/robertbaker/spoolsync/commit/7474418daaad33a4b3b4adfd9da4bfc8ab7182b8))

## [1.5.0](https://github.com/robertbaker/spoolsync/compare/spoolsync-cli-v1.4.2...spoolsync-cli-v1.5.0) (2026-12-30)

## [1.4.2](https://github.com/robertbaker/spoolsync/compare/spoolsync-cli-v1.4.1...spoolsync-cli-v1.4.2) (2026-12-29)

## [1.4.1](https://github.com/robertbaker/spoolsync/compare/spoolsync-cli-v1.4.0...spoolsync-cli-v1.4.1) (2026-12-29)

### Bug Fixes

* saved-data text, assistant turn settings, Organize plan and Share links ([924a562](https://github.com/robertbaker/spoolsync/commit/924a56280843aac054e2df79e3fff3cd482a6960)), closes [#2](https://github.com/robertbaker/spoolsync/issues/2)

## [1.4.0](https://github.com/robertbaker/spoolsync/compare/spoolsync-cli-v1.3.2...spoolsync-cli-v1.4.0) (2026-12-24)

### Features

* refine settings ui and json import mapping ([40bd960](https://github.com/robertbaker/spoolsync/commit/40bd960ff3b899abb296e208d3c88cf8a5b9947b))

### Bug Fixes

* **assistant:** apply saved low-stock overrides ([b548bab](https://github.com/robertbaker/spoolsync/commit/b548babdd24734bb990e5141c682b7a4adcaef53))
* **assistant:** move off retired Claude models ([cc67b80](https://github.com/robertbaker/spoolsync/commit/cc67b80e6b83a5907d50681ee72509b15c60ae7a))
* carry loaded spool locations through storage renames ([40529cb](https://github.com/robertbaker/spoolsync/commit/40529cb9cf0206e9e11e1e0bc668550dcb9ebed9))
* **cli:** run organize --find and --missing after --arrange or storage setup ([54887ea](https://github.com/robertbaker/spoolsync/commit/54887ea8524870cbf1964732a6173f1983e83044))
* **export:** preserve filament specs in inventory downloads ([3f9bb4d](https://github.com/robertbaker/spoolsync/commit/3f9bb4df1291e6d6614292127155282659507cd7))
* **import:** recognize quoted spreadsheet headers during detection ([fa944ad](https://github.com/robertbaker/spoolsync/commit/fa944ada6d3454bc20d50691b0a8c8f34bd5bb91))
* **insights:** apply half-gram tolerance before rounding and keep pins in sync on failed writes ([e614c01](https://github.com/robertbaker/spoolsync/commit/e614c014a0450784f7b0f0f55cb01ba1ae531cc4))
* **insights:** keep linked weights and duplicate chart labels ([c277b95](https://github.com/robertbaker/spoolsync/commit/c277b9505cdb1b36bd98769511fd0b2231b88764))
* **insights:** remember files with repeated spool ids ([96c5c73](https://github.com/robertbaker/spoolsync/commit/96c5c739bc5fe33a97fb23800a1eadcc0d5923d5))
* keep imported shelf slots outside configured capacity ([3294bea](https://github.com/robertbaker/spoolsync/commit/3294beaf93cc2a04ca0bc0909604f5a776c77114))
* keep spare shelf capacity visible beside overfilled bins ([3f9b93c](https://github.com/robertbaker/spoolsync/commit/3f9b93c6f9865d85ae5fd65082dfd1d42a644d0e))
* **organize:** keep check-off answers when renaming storage ([f1224b9](https://github.com/robertbaker/spoolsync/commit/f1224b9cd026fb3195ba681282730a97f4cf0a8b))
* **organize:** list storage units in auto-arrange order ([134b818](https://github.com/robertbaker/spoolsync/commit/134b818dc3d9aa89dba543563d36d903f806b66c))
* **organize:** suggest a spot without seating unplaced spools first ([fcb7597](https://github.com/robertbaker/spoolsync/commit/fcb759798a436863240cf7eb3e67a5a27cee48a9))
* preserve auto-arrange priority on storage rename ([737b438](https://github.com/robertbaker/spoolsync/commit/737b4380e7b4cf93905a1a62b0798d1249844e46))
* preserve literal storage names in shelf layouts ([5228726](https://github.com/robertbaker/spoolsync/commit/52287267282abf0beb8a1ab8c97805f2b268fc17))
* report accurate assistant stock and storage availability ([222a8f8](https://github.com/robertbaker/spoolsync/commit/222a8f88d131b189a4fcd42ea0bcc0eec6ee0c2f))

## [1.3.2](https://github.com/robertbaker/spoolsync/compare/spoolsync-cli-v1.3.1...spoolsync-cli-v1.3.2) (2026-12-18)

### Bug Fixes

* keep low-stock rules and reorder groups accurate ([7502be5](https://github.com/robertbaker/spoolsync/commit/7502be5d127d27b3d6bcbf830b83836083b5b18e))

## [1.3.1](https://github.com/robertbaker/spoolsync/compare/spoolsync-cli-v1.3.0...spoolsync-cli-v1.3.1) (2026-12-17)

### Bug Fixes

* **reference:** honor cache settings and keep catalog results current ([f43d51e](https://github.com/robertbaker/spoolsync/commit/f43d51eac99f604055cab6de37cb4011bd64d929))
* restore cached app builds and keep nylon grades separate ([75c664e](https://github.com/robertbaker/spoolsync/commit/75c664ef3cc87b6c05fd56d38cfedccea34533fb))
* **workshop:** validate readings and make every drying entry reachable ([138b60f](https://github.com/robertbaker/spoolsync/commit/138b60f078b14a0db2be61bc933353db7164d679))

## [1.3.0](https://github.com/robertbaker/spoolsync/compare/spoolsync-cli-v1.2.0...spoolsync-cli-v1.3.0) (2026-12-17)

### Features

* **cli:** accept --completion ([8a18f49](https://github.com/robertbaker/spoolsync/commit/8a18f4952d3bc24fb5856f76282ae4e09886b388))

### Bug Fixes

* **cli:** keep rollback files and log across failed organize writes ([574c53b](https://github.com/robertbaker/spoolsync/commit/574c53b397878413ccbf466136dc45c6fc016121))
* **cli:** save settings paths absolute relative to the config file ([491847a](https://github.com/robertbaker/spoolsync/commit/491847a19599372f4e141483f31aaa413073d769))
* **cli:** stop watch on watcher failure and close watchers reliably ([e3f1776](https://github.com/robertbaker/spoolsync/commit/e3f1776c5350e713988a71fa25ea87dd41d5d5f2))
* **core:** ignore zero diameter/weight when matching reference spools ([28c71dc](https://github.com/robertbaker/spoolsync/commit/28c71dcccb2a0f73f20602f5d43ce45dfa2f9a6d))
* **core:** keep existing bulk-edit parts when a patch part is unusable ([d27bdb7](https://github.com/robertbaker/spoolsync/commit/d27bdb79a4e2c1741ef0d245ed9e345bfa6a8bdc))
* **core:** round derived weights in FilamentDB and FilaMeter loads ([edb3214](https://github.com/robertbaker/spoolsync/commit/edb321406cefe81d84a5bba3566409cf77959f99))
* **core:** treat a missing assistant offset as missing, not zero ([120c795](https://github.com/robertbaker/spoolsync/commit/120c795ac087bbfb917c571fc849fa8c595ceebf))
* protect real inventories from sample cleanup and resolve spaced label IDs ([81c369a](https://github.com/robertbaker/spoolsync/commit/81c369aa52b9ed9bcca3eb21b9d657a60c52da0b))
* reconcile stock history and protect loaded inventories from samples ([93305a2](https://github.com/robertbaker/spoolsync/commit/93305a2806fc949d8289f38d7b43d95d6c781556))
* **spoolsync-cli:** report partial apply failures and run write-locations after storage setup ([b1b2b19](https://github.com/robertbaker/spoolsync/commit/b1b2b190827195c5ce6f256bddd90538214802dd))

## [1.2.0](https://github.com/robertbaker/spoolsync/compare/spoolsync-cli-v1.1.0...spoolsync-cli-v1.2.0) (2026-12-17)

### Features

* **apply:** emphasize failed write results, wrap long messages, add focus rings; balance share action buttons on mobile ([2394cb5](https://github.com/robertbaker/spoolsync/commit/2394cb5646f8df83fb7123ddfa357e676221fb41))
* **apply:** merge undo/redo and copy actions into one toolbar, fix card count separator ([1a931fe](https://github.com/robertbaker/spoolsync/commit/1a931fe895b46ddfd23c45287ba0716bee590771))
* **app:** sync aria-invalid with :user-invalid on required fields ([f3895e5](https://github.com/robertbaker/spoolsync/commit/f3895e5656b40dcbacdbc99ce2ff75089ae98149))
* **app:** view transitions, press feedback, popover/dialog motion, overscroll containment ([efa69a1](https://github.com/robertbaker/spoolsync/commit/efa69a1179b7956ae670c1aac8ea9be67edd30ba))
* **assistant:** touch-size controls, focus rings, chat log role; palette selection accent and hide key hints on touch ([7e116d9](https://github.com/robertbaker/spoolsync/commit/7e116d998ef61f598ec71e02817381431ca12bd2))
* **cleanup:** clearer summary, separated filters, tinted change line, group heading rule ([cccf1b6](https://github.com/robertbaker/spoolsync/commit/cccf1b61ef7e7c2a8290a14c48d13ac73ff8cb24))
* **core:** support 1904 date format in spoolmaster imports ([f247df7](https://github.com/robertbaker/spoolsync/commit/f247df7b3ca266e79a2e8362860f72dfcce427d2))
* **health:** two-column stat tiles on phones, assistant empty-state reset, typing dots and wrapping, calmer sync history preview text ([755c922](https://github.com/robertbaker/spoolsync/commit/755c922b3f7fcaef2d449c399c8c00cbae060a1c))
* **insights:** add a jump-to bar for the long insights page ([78beb77](https://github.com/robertbaker/spoolsync/commit/78beb77687947ce994e29f899d2079e5fb1ed22a))
* **insights:** grade-coloured health meter, +/- table disclosure, larger text-button targets ([50e9deb](https://github.com/robertbaker/spoolsync/commit/50e9deb7f7c17f8bb774aa6e5e3aa05f7a89abcb))
* **insights:** right-align numeric columns in chart data tables ([085bf5b](https://github.com/robertbaker/spoolsync/commit/085bf5b39a16dd06382799d3fb34ea7e14e4a587))
* **inventory:** clearer sort state, tinted header, roomier mobile rows and footer ([d7aca9e](https://github.com/robertbaker/spoolsync/commit/d7aca9ef3aa433ad911c7ad3afe3e839c91b499c))
* **inventory:** consistent toolbar chip sizing, roomier unit toggle and columns list ([f49a4ee](https://github.com/robertbaker/spoolsync/commit/f49a4ee9ddf1508d48bdefce59f118d094e3f9df))
* **inventory:** drawer safe-area padding, larger close target, wrapping long IDs and notes, body scroll lock ([b2a0403](https://github.com/robertbaker/spoolsync/commit/b2a0403ba729af261d23219e425e5070bdab139d))
* **inventory:** group export and copy actions into one Export menu ([35385e7](https://github.com/robertbaker/spoolsync/commit/35385e765c6c6f004804801f9284f0666cc63f7d))
* **inventory:** narrower ID column and scroll-edge shadows on the spool table ([3af0297](https://github.com/robertbaker/spoolsync/commit/3af0297f40db9aa60af4a7d302063494970c1760))
* **inventory:** phone table shows name, colour and remaining without sideways scroll; centered dashed empty states, chip focus ring ([47cfd31](https://github.com/robertbaker/spoolsync/commit/47cfd312aa79c2b9b236370cad8b9286e52cf4eb))
* **inventory:** sticky drawer header, dimmed empty fields, sticky field column, grouped edit forms ([a297126](https://github.com/robertbaker/spoolsync/commit/a297126ae18d0616c51ec516da19140d96f9b1d9))
* **inventory:** tidy saved-view actions, columns popover fit and shelf unit header ([6d0ae29](https://github.com/robertbaker/spoolsync/commit/6d0ae29e648065cc6b9315b1311a6aaa54e1e295))
* **onboarding:** polish tour, setup and shortcuts dialogs ([5d6bb7d](https://github.com/robertbaker/spoolsync/commit/5d6bb7d931ac36304ed838b7a8c7bb8676a8db79))
* **onboarding:** segmented setup progress, mobile-width dialog actions, clearer selection and focus states in health panels ([92f6355](https://github.com/robertbaker/spoolsync/commit/92f63550c0caadbbc30837745965e6185b016a3c))
* **organize:** compact toolbar, one-row check-off buttons on mobile, tidier file pickers ([027570b](https://github.com/robertbaker/spoolsync/commit/027570b551bff5c5c6fd45cc987f00170008ba3c))
* **organize:** focus rings and hover on shelf map and storage setup, removed/added diff emphasis, danger-toned rollback confirm ([d30d8ba](https://github.com/robertbaker/spoolsync/commit/d30d8ba47ed719d8d1fbe54db7deadf3182098b8))
* **reference:** disclosure markers on cleanup rules/warnings, caution outline on overwrite, accepted tint and focus ring on reference cards ([17ff5b9](https://github.com/robertbaker/spoolsync/commit/17ff5b9034f45f8efc9be66c5b9e1287767debc1))
* **reference:** fix swatch pills leaking from global .chip, add disclosure markers, style file picker ([5291dca](https://github.com/robertbaker/spoolsync/commit/5291dcad260907df3f314cb433f071b28b6a7241))
* **review:** chevrons on bulk panels, localized selection count ([16cbcfc](https://github.com/robertbaker/spoolsync/commit/16cbcfca98dcec83f5d99e47bf8f9b86263aaaa1))
* **review:** compact mobile progress steps and header ([0ae0af9](https://github.com/robertbaker/spoolsync/commit/0ae0af9c56d5e369e13f23e8b019f8a966c68e7a))
* **review:** shrink sample and answered-matches cards on mobile ([b805dbc](https://github.com/robertbaker/spoolsync/commit/b805dbc134b82351ea76055e7974d745ce98d11f))
* **settings:** consistent select widths, hover and focus states, safer wrapping in saved data and backup review ([70c09e4](https://github.com/robertbaker/spoolsync/commit/70c09e4f9b48009bc1d508505e4cd4c44bb2f65e))
* **settings:** implement search and navigation bar ([82c6cc5](https://github.com/robertbaker/spoolsync/commit/82c6cc534f26b9993b0fe01627784ff07f5f6d51))
* **settings:** quiet destructive triggers, list loaded inventories before the clear action ([8638b31](https://github.com/robertbaker/spoolsync/commit/8638b31f2c984d843fd75210fd427659488e08c9))
* **share:** sticky card preview on wide screens, explicit no-match state, larger touch targets ([bb5bac5](https://github.com/robertbaker/spoolsync/commit/bb5bac5fa45b25779eb582d64fd7887f9519c4d4))
* **shell:** collapse sidebar footer into Help and Appearance groups ([41ec5a6](https://github.com/robertbaker/spoolsync/commit/41ec5a697a9f7058a2bfb99633ae01a5f91e5057))
* **shell:** enhance section reveal and import queue handling ([6723b88](https://github.com/robertbaker/spoolsync/commit/6723b888546c104c6fe8410872d4798b27d5131f))
* **shell:** scrim behind the mobile More menu and fade-in for PWA status pills ([c74443f](https://github.com/robertbaker/spoolsync/commit/c74443f1feca05524f59fb18b739d93ba384e9c9))
* **site:** polish forms, accent picker, prose and changelog styles ([24d8d04](https://github.com/robertbaker/spoolsync/commit/24d8d04d346ddb539529db1c37e92b867554daa2))
* **sources:** error styling, busy progress bar and long-text wrapping for connection status ([7055312](https://github.com/robertbaker/spoolsync/commit/705531222dba99c0ee10e4ed6634e16a2bb517b0))
* **sources:** group start options in a card, flow other-service chips, tighten empty state and mobile form ([13776e5](https://github.com/robertbaker/spoolsync/commit/13776e5cd0b7f797bd555398367338b30e314889))
* **sync-history:** clearer timeline current marker, highlighted target value, mobile filter grid ([ce676c8](https://github.com/robertbaker/spoolsync/commit/ce676c8877d72604130f7c5e9b58aa6249203bb9))
* **sync:** compact history controls and a one-row sample-data notice ([bc1262d](https://github.com/robertbaker/spoolsync/commit/bc1262d57214047a1ae0ea0c5bc17332f3b373b0))
* **sync:** highlight the chosen source value in field comparison, 2x2 match actions on mobile ([bf33c8d](https://github.com/robertbaker/spoolsync/commit/bf33c8d4d39cf040d14a44df6d0068ae3a8abc0b))
* **sync:** one sticky progress bar with plan shortcut; history in header; tools beside the spool list ([4c1770b](https://github.com/robertbaker/spoolsync/commit/4c1770bcb78f654f98ef5c81467ca5bf9d370490))
* **ui:** modernize dialog styling and accessibility ([1fe4d46](https://github.com/robertbaker/spoolsync/commit/1fe4d468d2241ca7fa7c33b7f1166b6930b0ffe0))
* **workshop:** add a jump-to bar ([90407b8](https://github.com/robertbaker/spoolsync/commit/90407b82c9942e2cd17ad01b1bf522b85fc5ba7a))
* **workshop:** hover and focus polish for the spool picker, safer wrapping, primary set-location action in Organize ([6a8be38](https://github.com/robertbaker/spoolsync/commit/6a8be381cbcf6300aee07d086456e0bf17e65b0b))

### Bug Fixes

* **app:** mobile toast placement, sticky settings nav offset, font/source paths ([67c595b](https://github.com/robertbaker/spoolsync/commit/67c595b0e341cf01389eea5748be7e97cb11c3c5))
* **core,web:** strip redirect body headers and allow changelog collapsibles to toggle ([0ffdce8](https://github.com/robertbaker/spoolsync/commit/0ffdce8b87e4ada5aee114b30f18eb950687298f))
* **core:** linear-time xlsx parsing with a cell budget, UTF-16/Windows-1252 text decoding, sep= with CR, Filadex non-scalar ids ([ff17f62](https://github.com/robertbaker/spoolsync/commit/ff17f6207faa3ee40c7d4603561d7da9f95a6472))
* **export:** no binary noise in derived weights, guard borrowed Filament DB CSV cells, guard report CSV columns ([a7dcb52](https://github.com/robertbaker/spoolsync/commit/a7dcb526c3838a7466280cdeeee812f78936f9eb))
* find linked spools in Sync search and Share links ([7426a31](https://github.com/robertbaker/spoolsync/commit/7426a31078800493b0cac3098ec2bf3de2a62b70))
* **review:** match filter dropdown and search heights and widths ([ab0028d](https://github.com/robertbaker/spoolsync/commit/ab0028d0eb3567b4697a16cdbb3245ac5e8687c6))
* **security:** MCP refuses model-chosen hosts while credentials are set, and Spoolman/Filament DB clients drop cross-origin redirects ([117bb3a](https://github.com/robertbaker/spoolsync/commit/117bb3a30686d3a0046c131e990bc39625a5669a))
* **site,core:** fix header z-index and add core comparison regression tests ([a29c664](https://github.com/robertbaker/spoolsync/commit/a29c664bde717cea961c98767811944790e560e9))
* **web:** reset stale source filter, translate toasts and changelog note, faster low-stock sort, redraw saved chat html, wire shelf print button ([e4ddafc](https://github.com/robertbaker/spoolsync/commit/e4ddafcba1679e2b19e5266d036c4c940376f5be))
* **weigh-in:** accept flat tare maps with a brand named tares ([b122ac0](https://github.com/robertbaker/spoolsync/commit/b122ac0f48b374b2a3ea4361952288db51875585))

## [1.1.0](https://github.com/robertbaker/spoolsync/compare/spoolsync-cli-v1.0.0...spoolsync-cli-v1.1.0) (2026-12-15)

### Features

* **assistant:** suggest organized spot for spool ([3bbb23e](https://github.com/robertbaker/spoolsync/commit/3bbb23e504c216aa89641cbe76d72677ba6df88f))
* **cli:** serve the MCP server as `spoolsync mcp` and drop the spoolsync-mcp package ([2c610a9](https://github.com/robertbaker/spoolsync/commit/2c610a95bc66c0c3428e3e76eaad23f3ac234fc2))
* **i18n:** add export failed localization strings ([88e8910](https://github.com/robertbaker/spoolsync/commit/88e891042b05614f38d6557e53b1f57c580cbd8a))
* **mcp:** add web app UI automation tools ([7ff2ed5](https://github.com/robertbaker/spoolsync/commit/7ff2ed56888787f433af47a95428c1b9ef7123d5))
* **site:** add support and affiliate links to homepage ([5e7b7a1](https://github.com/robertbaker/spoolsync/commit/5e7b7a108de6a596bdea1b579d75adf1ea0d7354))
* update deployment to app subdomain and refine import logic ([0355463](https://github.com/robertbaker/spoolsync/commit/03554637ae6d053806c87395eeb32b5d25e2ee66))
* **web:** collapsible app sidebar and trim footer links ([4a6ae01](https://github.com/robertbaker/spoolsync/commit/4a6ae01e9f89fb36a172bf72214b0ba5f690aef1))
* **web:** list AI settings, chat, drying log and recent commands in saved data ([5a46003](https://github.com/robertbaker/spoolsync/commit/5a4600365c8babc8709bd3f99053fb6e804847a3))

### Bug Fixes

* **assistant,insights,sync:** table columns, history trimming, CSV formulas, limits, share low-stock, id search ([a1ae7aa](https://github.com/robertbaker/spoolsync/commit/a1ae7aa8dfe1c5c9e846089fb45724b45501b2a6))
* **ci:** check Cloudflare site bundle output ([7a8c778](https://github.com/robertbaker/spoolsync/commit/7a8c778a2ecfbb255e2ec106cc00b3bc00334de5))
* **cli:** MCP output decoding, bash/zsh completion, rename-storage, export modes, flag-position scan ([d62cb58](https://github.com/robertbaker/spoolsync/commit/d62cb58d0aadcb908bfc2bf8a8963e2316daf4bb))
* **cli:** organize refuses to overwrite its input files ([17a62d9](https://github.com/robertbaker/spoolsync/commit/17a62d959b9ceec1bd911966cee3d981a123812f))
* **core:** clear body on 303 redirects ([e247d4f](https://github.com/robertbaker/spoolsync/commit/e247d4fcf52d1565bda8c3da61140ed87f9651ae))
* **core:** tolerance boundary, dotted decimals in reference files, equal day/month dates ([f00882e](https://github.com/robertbaker/spoolsync/commit/f00882edd53a18893582cf70131b9024ce9fce95))
* **core:** UPC/EAN barcode match, cleared organize targets, rack NaN, bed temp swap, rollback verify, report clamp, health issue id ([fc8b68b](https://github.com/robertbaker/spoolsync/commit/fc8b68bee478076676edd28c833d876aec6c4438))
* **filadex:** positive diameter/density, bed-first temps, null cleared weights, kg parsing ([6732bb2](https://github.com/robertbaker/spoolsync/commit/6732bb21c0066d6bacb5be85cb64afee498a4d45))
* **filament-db,bambuddy,spoolhoarder,3dfp:** tare round trip, inherited temps, clamp weights, case-only moves, notes column ([39c850a](https://github.com/robertbaker/spoolsync/commit/39c850a140bbef84b459ed1f50d18d5413da5995))
* **site,e2e:** update adapter docs and comments, skip scroll-driven animations in a11y waits ([adda43c](https://github.com/robertbaker/spoolsync/commit/adda43c7e618d0ccdcf6c8a59da713438470fb68))
* **site:** derive connected-tools chips from the registry, clear changelog search timer on close, merge colliding tag pages, align tare text ([61d070c](https://github.com/robertbaker/spoolsync/commit/61d070c7c2c0de9e7c2de7b4b95ec5478ebeee8d))
* **site:** pre-rendered filament length matches the estimator ([90b325d](https://github.com/robertbaker/spoolsync/commit/90b325d960d014c4d8afca7394d7fa8579e0917f))
* **spoolkeep,filameter,printstudio:** colour detection, cumulative updates, stock rounding ([31259f8](https://github.com/robertbaker/spoolsync/commit/31259f8bf67e1fedbf4aeea37bcab560031af807))
* **spoolman:** keep renamed vendors, reuse existing vendor, blank cells stay empty ([47d1c44](https://github.com/robertbaker/spoolsync/commit/47d1c44c5349720b4b13f673383b0984c0b84a74))
* **tigertag:** own-key backups, valid Firestore numbers, strict rack paging, NaN diameter ([8186633](https://github.com/robertbaker/spoolsync/commit/8186633833007c0f24ccfcedb7d52499df12fc8f))
* **tools:** social card crash, type-check tools, bundle-size check on empty build ([e216be2](https://github.com/robertbaker/spoolsync/commit/e216be254dc4d94716efa1d8ecdd13b2115ecf7a))
* **web:** forget groups clear related drafts, guard late connection saves, stale model lists, saved-view status ([c939aeb](https://github.com/robertbaker/spoolsync/commit/c939aeb6358eecbbd5f5fffd56ad2e31ecc851ff))
* **web:** saved views merge across tabs, sample-data guard, validate stored JSON, health error, slash listener leak ([54b5da3](https://github.com/robertbaker/spoolsync/commit/54b5da34e7dca873933dd966018b40b90ef12578))

## [1.0.0](https://github.com/robertbaker/spoolsync/compare/spoolsync-cli-v0.12.0...spoolsync-cli-v1.0.0) (2026-12-15)

### ⚠ BREAKING CHANGES

* **site:** drop the saved-settings dialog and tighten the CSP
* **site:** remove the old inventory pages in favour of the app

### Features

* arrange spools into storage automatically ([c584247](https://github.com/robertbaker/spoolsync/commit/c5842471c00e4b01aa537d0d3ccdd7691c894876))
* **cli:** serve the web app with `spoolsync web` ([01a7e6e](https://github.com/robertbaker/spoolsync/commit/01a7e6ea1b23ef542e1ba800fc6b7f7fc095a63f))
* **core:** add advanced arrangement customization controls ([9b48e8d](https://github.com/robertbaker/spoolsync/commit/9b48e8dc518d7951109903960376cb5c97e8c876))
* **core:** add health corrections and single-inventory cleanup ([46677b8](https://github.com/robertbaker/spoolsync/commit/46677b8fa5dd8263b5dcfbf0d58ee4e17cad252d))
* **core:** expand organize, TigerTag, sync history, CLI, and MCP support ([794b0a8](https://github.com/robertbaker/spoolsync/commit/794b0a8555dd53bd18fe502f4c1684d044a05260))
* **core:** record confirmed Spoolman writes and guard rollback restores ([5bb4983](https://github.com/robertbaker/spoolsync/commit/5bb498339056f11c3c7fea93db2bf0ab776f0073))
* **i18n:** add translations for chart grouping and filament data ([1d90171](https://github.com/robertbaker/spoolsync/commit/1d90171c8c817a938e3a3ab2da9620b4806ab715))
* **mcp:** add MCP server for docs, CLI previews, and web app control ([c75e225](https://github.com/robertbaker/spoolsync/commit/c75e225a9ca6d1b52e83a24526e528bff3c738bf))
* **mcp:** add webapp_wait and occurrence targeting ([2ce448e](https://github.com/robertbaker/spoolsync/commit/2ce448e39288d91dc53ad46b7e5f32abe66bd231))
* **mcp:** let the web app tools choose select options ([d34ca98](https://github.com/robertbaker/spoolsync/commit/d34ca98f362bd397890e95b49b7fdcc0418b0e8e))
* **mcp:** support all Svelte app routes and controls ([b34662e](https://github.com/robertbaker/spoolsync/commit/b34662e830da790b7515dd65252eeb66e58e0dde))
* **site:** point inventory links at /app/ ([9d79d54](https://github.com/robertbaker/spoolsync/commit/9d79d548cfa822270df1ec96e2c5b229ca2eb7d3))
* **web-shared:** update inventory navigation link ([cf3c20b](https://github.com/robertbaker/spoolsync/commit/cf3c20b09b63ae16963ff6e2e90d2b9a382cda67))
* **web:** add AI assistant panel, settings, and tool runtime ([da95305](https://github.com/robertbaker/spoolsync/commit/da95305182c60bbad0aea76db277e5f326c52c2e))
* **web:** add Apply alternate downloads and per-service export notes ([86428f2](https://github.com/robertbaker/spoolsync/commit/86428f210098140945feac9bc356a71a9511a9d4))
* **web:** add dedicated Svelte inventory app ([3a4cc34](https://github.com/robertbaker/spoolsync/commit/3a4cc34b3afcb44bc55de192c9d73e37e8e0b509))
* **web:** add inline drawer actions, sticky bars, and workflow polish ([44b3794](https://github.com/robertbaker/spoolsync/commit/44b37947db81f8fe6cd7c29d97834cc4b51a670a))
* **web:** add inventory screen, health fixes, and spool filters ([32365db](https://github.com/robertbaker/spoolsync/commit/32365db080baad6d6628c50f83b9f9ff18866eb4))
* **web:** add language choice to the app ([2b377a8](https://github.com/robertbaker/spoolsync/commit/2b377a856f5ee739be9db766b45226b1da8664d3))
* **web:** add organize and share capabilities ([6a70ada](https://github.com/robertbaker/spoolsync/commit/6a70adaddfa78473a4821fb68d930fd61443980c))
* **web:** add Spoolman rollback from sync history and persist health drafts ([2025bf3](https://github.com/robertbaker/spoolsync/commit/2025bf3cf50493b304723f5ceb3ccab25f59bc44))
* **web:** add Sync and Apply selection history, preview search, and paging ([61028d0](https://github.com/robertbaker/spoolsync/commit/61028d0a20ad0ecaad11388b0238016002c34ab3))
* **web:** close gaps with the old inventory pages ([2cd6881](https://github.com/robertbaker/spoolsync/commit/2cd6881c58e54ff7103c379efb2175923d4e54e9))
* **web:** dedicated app on app.spoolsync.com with full parity ([be8ca3a](https://github.com/robertbaker/spoolsync/commit/be8ca3a06ccf6b823c59e5eebff36114f1b1de01))
* **web:** enable sync history step comparison ([e5cfb06](https://github.com/robertbaker/spoolsync/commit/e5cfb0646884c8c369f8ee000746a51af9da08c0))
* **web:** filter rollback outcomes in attempt comparison ([1b2655f](https://github.com/robertbaker/spoolsync/commit/1b2655f90717d0f9268c8a26ec891553488cc757))
* **web:** implement rollback result persistence and attempt comparison ([dab1481](https://github.com/robertbaker/spoolsync/commit/dab1481b1e6c5ddac80c60b9428c8c1986506435))
* **web:** improve sync workflow and review experience ([7c9dc97](https://github.com/robertbaker/spoolsync/commit/7c9dc97cf7b6ec0d7e622c318385ba02d69e9862))
* **web:** stage spool health fixes from drawer ([f7de33e](https://github.com/robertbaker/spoolsync/commit/f7de33e1772d7c0a9e389a6906a2201236274d37))
* **web:** support color and location grouping in charts ([1f6c9a5](https://github.com/robertbaker/spoolsync/commit/1f6c9a544c652f1d96716c683e5d8fa79680f100))
* **web:** translate cleanup and reference data ([960c1fe](https://github.com/robertbaker/spoolsync/commit/960c1fef76acc3065073955ac9926e3530102fda))
* **web:** translate inventory health and bulk fixes ([772d61d](https://github.com/robertbaker/spoolsync/commit/772d61dfdac9d664979a11c5d66d659c5b0091bc))
* **web:** translate Organize ([3c495b3](https://github.com/robertbaker/spoolsync/commit/3c495b36936773a2a97f15d8038c9cb51d3a412c))
* **web:** translate remaining app screens and shell ([e82ae5c](https://github.com/robertbaker/spoolsync/commit/e82ae5ca91b7613781084335e0f5f04311706ea5))
* **web:** translate Share and finish language coverage ([b4b424a](https://github.com/robertbaker/spoolsync/commit/b4b424a066f33f9b1dbbde87294a23a5871edb7e))
* **web:** translate Sync history and rollback ([938c130](https://github.com/robertbaker/spoolsync/commit/938c1308cfb74d51f0640f1d2b539215389306eb))
* **web:** translate the Apply screen ([8bcc33e](https://github.com/robertbaker/spoolsync/commit/8bcc33eb7eec7809a5a1087bc2bdcab2a788be79))
* **web:** translate the Insights screen ([01ba77d](https://github.com/robertbaker/spoolsync/commit/01ba77d0e210b61c7ea1b248278168c23d98bce3))
* **web:** translate the Inventory screen ([ef5745b](https://github.com/robertbaker/spoolsync/commit/ef5745ba2f16aa4865ada50b9d774f23585f1388))
* **web:** translate the Load screen ([c071315](https://github.com/robertbaker/spoolsync/commit/c07131566e0f162c65886d340b49568a8a6525c7))
* **web:** translate the service connection forms ([e9e4ec9](https://github.com/robertbaker/spoolsync/commit/e9e4ec9bf76713a6e59fc88fbab583f89ec97930))
* **web:** translate the Settings screen ([bbe2891](https://github.com/robertbaker/spoolsync/commit/bbe289164e61925a2123adf80a8bcb8e5e4070bf))
* **web:** translate the Sync review screen ([70d3e35](https://github.com/robertbaker/spoolsync/commit/70d3e35db88381430414bd4ccc660c3bed33e8b3))
* **web:** translate the Workshop screen ([3984a51](https://github.com/robertbaker/spoolsync/commit/3984a510d075098ce376412017811a92f4607a51))

### Bug Fixes

* **affiliates:** update store handling ([bfc3048](https://github.com/robertbaker/spoolsync/commit/bfc3048262dd466d524d0420d4ea15105ce88610))
* **cli,mcp:** keep saved rollback files on write, skip --no-user-config for standalone modes, and serialize web app lifecycle ([0352d1e](https://github.com/robertbaker/spoolsync/commit/0352d1e3b719af6db39b54ea2664e7edf95994fa))
* **core, site:** improve path and numeric validation ([6a8e585](https://github.com/robertbaker/spoolsync/commit/6a8e585ff7198edb5ec6af8d5fc9bf99e2cad081))
* **core:** keep link URLs intact in assistant markdown, sanitize label colors, and compare rollback values by field ([87841e2](https://github.com/robertbaker/spoolsync/commit/87841e2675ec87a2c02efe3bc3a5e02c08acca9a))
* **core:** reject negative weights and prices and harden insight totals ([8132022](https://github.com/robertbaker/spoolsync/commit/8132022cc628cb544e58dce73c8feb7cb119a918))
* **hooks:** lint staged files in batches ([1118ee7](https://github.com/robertbaker/spoolsync/commit/1118ee7e68b85aca6f27179cf62558c4c1422cc0))
* keep arrange inside saved storage and tidy organize edge cases ([b52c398](https://github.com/robertbaker/spoolsync/commit/b52c398ae4e5adcad407c5e7643fdcbe495e4579))
* keep shelf-map moves from changing saved storage ([94b4875](https://github.com/robertbaker/spoolsync/commit/94b48756d7fe8d3e167944a41a10529b93054568))
* **site,web:** fix resource card cropping, hero wrap, workshop row clipping, and share actions ([982cf0e](https://github.com/robertbaker/spoolsync/commit/982cf0e574246987464917b4beb4bbc1b516e63a))
* **site,web:** improve focus handling, touch targets, and weigh-in tare matching ([a830209](https://github.com/robertbaker/spoolsync/commit/a8302092ef720f29502f63b914c219318c2ef3fb))
* **site:** pin tablet hover-rail footer controls to prevent horizontal shift ([52af2b6](https://github.com/robertbaker/spoolsync/commit/52af2b6e68c311337e538eeb59fdcb7bfc974407))
* **web,site:** improve responsive grids and tablet rail layout across viewports ([8ad177f](https://github.com/robertbaker/spoolsync/commit/8ad177fc0e851909080d5e3c59c63df480227056))
* **web,site:** polish dropdowns, rail icons, FAB clearance, and label alignment ([15af30f](https://github.com/robertbaker/spoolsync/commit/15af30fe5d300bcd0d6b77a02f7148e4f41d93c8))
* **web:** align select padding across remaining feature screens ([1a49a97](https://github.com/robertbaker/spoolsync/commit/1a49a978d5a022ee57d7584b6e79284dbc045452))
* **web:** finish the Organize progress download ([ac5d9e7](https://github.com/robertbaker/spoolsync/commit/ac5d9e73c3ce2bda4f9ca62e2f1689f03fefbbcb))
* **web:** fix drawer table wrapping, workshop mobile overflow, and bottom nav docking ([9514f01](https://github.com/robertbaker/spoolsync/commit/9514f01a71c7ae56038eca61d3194f8b067a864a))
* **web:** keep share card values whole and skip zod's eval probe ([2149971](https://github.com/robertbaker/spoolsync/commit/2149971927d35a975d0ce91c5bf0eba82fd4489d))
* **web:** preserve select chevron padding in health and rollback filters ([858b1a0](https://github.com/robertbaker/spoolsync/commit/858b1a077d3ffc88b21692be2b336bf78fb754f0))
* **web:** show every shop for low spools and add About links ([96fa415](https://github.com/robertbaker/spoolsync/commit/96fa415aa66b7c2176fc2c296c861c1459adf24d))
* **web:** tighten mobile sticky bar gap and group inventory tools ([3726a39](https://github.com/robertbaker/spoolsync/commit/3726a396f8d141280be99bdf52f01d38bd5220ca))

### Code Refactoring

* **site:** drop the saved-settings dialog and tighten the CSP ([ba72354](https://github.com/robertbaker/spoolsync/commit/ba7235498a9db25bcce3a318542633c5421aeb8e))
* **site:** remove the old inventory pages in favour of the app ([d0f59c8](https://github.com/robertbaker/spoolsync/commit/d0f59c895e3e86f77ea12e7b1c42436070c238b0))

## [0.12.0](https://github.com/robertbaker/spoolsync/compare/spoolsync-cli-v0.11.2...spoolsync-cli-v0.12.0) (2026-11-21)

### Features

* **ui:** improve web UI/UX, accessibility, dialogs, and copy ([78bb01b](https://github.com/robertbaker/spoolsync/commit/78bb01bdde8b81c041865fd22e82a2fb78e020a0))
* unify CLI brand color, fix changelog heading order, polish a11y ([7eac272](https://github.com/robertbaker/spoolsync/commit/7eac272e68903b90c709e144affd3318e1570b2c))

### Bug Fixes

* **cli:** restore LF line endings in README ([edac563](https://github.com/robertbaker/spoolsync/commit/edac563cc4c4761f32a8c1676957c8e87806d4dd))

### Performance Improvements

* **web:** serve optimized AVIF service logos and reserve sync skeleton height ([93ac8d2](https://github.com/robertbaker/spoolsync/commit/93ac8d2786b244424f94d8cd2608ffc6f5c4abb9))

## [0.11.2](https://github.com/robertbaker/spoolsync/compare/spoolsync-cli-v0.11.1...spoolsync-cli-v0.11.2) (2026-11-18)

### Bug Fixes

* **home:** clarify local data handling ([aedc906](https://github.com/robertbaker/spoolsync/commit/aedc90658fc61360d1295f9dce6d7ee3141c25fa))
* **home:** compact preview on small screens ([b01948a](https://github.com/robertbaker/spoolsync/commit/b01948ab5d0faeba3f70405e4019be60c0bb6278))
* **home:** prevent source badges clipping on mobile ([a99032e](https://github.com/robertbaker/spoolsync/commit/a99032e1a02770647ad78b6627a083b35ee72d86))
* **sidebar:** add mobile drawer modality, focus handoff, and backdrop scroll containment ([6116f86](https://github.com/robertbaker/spoolsync/commit/6116f866bffdbcc20a6ae4c2884bb0c5c218f4f4))
* **test:** align sort e2e with omitted aria-sort and type awaited rejects matchers ([21f5ea7](https://github.com/robertbaker/spoolsync/commit/21f5ea781677a19ea9c33da07264ddaff9a8d598))
* **ui:** focus invalid connection fields and link range error descriptions ([5d2a89f](https://github.com/robertbaker/spoolsync/commit/5d2a89fa71344c1803337f7304aecd8651bb2487))
* **ui:** improve form validation aria sync, drawer focus return, and IME search ([5ce1bcf](https://github.com/robertbaker/spoolsync/commit/5ce1bcfac2c8e29aef8ae9acd56f28abe96e121a))
* **ui:** manage focus when manually dismissing toast notifications ([db165b1](https://github.com/robertbaker/spoolsync/commit/db165b1155efc6fa4354ff3388d6b707ae24d8c4))
* **ui:** omit aria-sort on unsorted columns and announce table sort changes ([06b1642](https://github.com/robertbaker/spoolsync/commit/06b1642dfaaf74a547622604643fefe5f9372762))
* **ui:** preserve forced-colors gradient text, tour dialog polish, and sync filter focus ([dcbca9c](https://github.com/robertbaker/spoolsync/commit/dcbca9c746b8dd0b34d3beb0a7e34e842291f678))
* **ui:** respect reduced motion on shimmer, enlarge touch copy target, and guard palette IME ([1fe747e](https://github.com/robertbaker/spoolsync/commit/1fe747e2011f94a83e47fe2b1a1536202a8d82ea))

## [0.11.1](https://github.com/robertbaker/spoolsync/compare/spoolsync-cli-v0.11.0...spoolsync-cli-v0.11.1) (2026-11-17)

### Bug Fixes

* **shared:** handle non-error rejections in change application ([455f1b0](https://github.com/robertbaker/spoolsync/commit/455f1b0423b9c84df2afae05c7f6d8e5c59a430c))
* **stock:** prevent inherited properties from overriding stock levels ([9907882](https://github.com/robertbaker/spoolsync/commit/990788285442c2c1cbe4fdc65adb78fcc65122b2))

## [0.11.0](https://github.com/robertbaker/spoolsync/compare/spoolsync-cli-v0.10.0...spoolsync-cli-v0.11.0) (2026-11-17)

### Features

* **health:** implement inventory data health score ([e05ce6c](https://github.com/robertbaker/spoolsync/commit/e05ce6cc622fb618ebfb10c7f2b117b0400fd5ec))
* **stock:** introduce low-stock policies and granular overrides ([da7338e](https://github.com/robertbaker/spoolsync/commit/da7338e9a4d5bca77ab0a6caee29471b3f8865c8))
* **sync:** link bulk selection to active filter criteria ([621853b](https://github.com/robertbaker/spoolsync/commit/621853bddb7e20dafe53c8ba743d5469f17a7a65))
* **workflow:** introduce generic column mapper ([9728797](https://github.com/robertbaker/spoolsync/commit/9728797df3db6bc7114e62901d8bd7506b0b4eb9))

## [0.10.0](https://github.com/robertbaker/spoolsync/compare/spoolsync-cli-v0.9.0...spoolsync-cli-v0.10.0) (2026-11-16)

### Features

* **cli:** introduce interactive mode for guided operations ([f0a6fbe](https://github.com/robertbaker/spoolsync/commit/f0a6fbeb26ce6cf3f33bf2c995b78d58ec7f4fac))

## [0.9.0](https://github.com/robertbaker/spoolsync/compare/spoolsync-cli-v0.8.0...spoolsync-cli-v0.9.0) (2026-11-16)

### Features

* **cli:** enhance help formatting and resilience ([515a336](https://github.com/robertbaker/spoolsync/commit/515a33634a43fe5dbe02c84bf6aeb380772d7bd6))
* **ui:** add slicer print job and material cost estimator ([650195d](https://github.com/robertbaker/spoolsync/commit/650195d6ab1e8a085c51e3e6af04f08342edac40))
* **ui:** clarify first-run inventory setup ([2df7506](https://github.com/robertbaker/spoolsync/commit/2df7506ae33c560b8a6c4f952666b04f8186e8d0))
* **ui:** elevate offline experience and stats cards ([e5d05ee](https://github.com/robertbaker/spoolsync/commit/e5d05eedc1c49fd7c474d5ba3d7aa5f15694381a))
* **ui:** improve inventory workflow experience ([5abd0d9](https://github.com/robertbaker/spoolsync/commit/5abd0d9bf08634aa96921834fc81b7da29336595))

### Bug Fixes

* **a11y:** improve TareCalculator semantics and step number contrast ([39026fe](https://github.com/robertbaker/spoolsync/commit/39026fe92111f5bbd3abb72e213b9289fb2f6316))

## [0.8.0](https://github.com/robertbaker/spoolsync/compare/spoolsync-cli-v0.7.0...spoolsync-cli-v0.8.0) (2026-11-14)

### Features

* add PrintStudio as a supported service ([e6dcc53](https://github.com/robertbaker/spoolsync/commit/e6dcc5350cbb449d7026f8c64cd696914f0e7703))

## [0.7.0](https://github.com/robertbaker/spoolsync/compare/spoolsync-cli-v0.6.0...spoolsync-cli-v0.7.0) (2026-11-12)

### Features

* **ui:** add workshop drying guide and polish workflow action bars ([4a7734a](https://github.com/robertbaker/spoolsync/commit/4a7734a6f64f2c87871a462af675410d2ebca3ac))
* **web:** add interactive tare weigh-in calculator and maker dropzone badges ([efa61ec](https://github.com/robertbaker/spoolsync/commit/efa61ecca42e085ef1610a0dbeeeaca48dd3efcd))
* **web:** add maker FAQ knowledge base and elevate privacy and CLI cards ([dcc0b85](https://github.com/robertbaker/spoolsync/commit/dcc0b8597b63657ada793c95724122fceb715304))
* **web:** enhance visual design with interactive components and ambient effects ([21386d1](https://github.com/robertbaker/spoolsync/commit/21386d16c4db724b25a252c0c19e299715dafec8))

### Bug Fixes

* **a11y:** resolve contrast and dl hierarchy across themes, polish drawer panels and matrix rendering ([9a15657](https://github.com/robertbaker/spoolsync/commit/9a1565745d6291f9a49d66086aa87d373d6bee10))

## [0.6.0](https://github.com/robertbaker/spoolsync/compare/spoolsync-cli-v0.5.0...spoolsync-cli-v0.6.0) (2026-11-10)

### Features

* **affiliates:** implement server-side redirection for affiliate links [skip-ci] ([f7b09f7](https://github.com/robertbaker/spoolsync/commit/f7b09f70b0e282b9b0624dd7bb4f457d9030f5e8))

### Bug Fixes

* **adapters:** align API writes and loads with upstream behavior ([ca4a6c4](https://github.com/robertbaker/spoolsync/commit/ca4a6c441bfa778290230b6a89a1798174d3fc1a))
* **e2e:** park the pointer off the sidebar and tighten CI timeouts ([eae730b](https://github.com/robertbaker/spoolsync/commit/eae730b3a785b6caa370bc987a20e338f245acd9))
* **sync:** close remaining review items ([71470ef](https://github.com/robertbaker/spoolsync/commit/71470ef3f36dfcc2f9a4b8225bb82f370c4f9ba5))
* **sync:** improve API compatibility and sync robustness ([288b52f](https://github.com/robertbaker/spoolsync/commit/288b52fbac4e1991439e34e2e2c342040cf5a5c3))
* **sync:** resolve review findings against upstream sources ([15ece53](https://github.com/robertbaker/spoolsync/commit/15ece53301884062832dc1a6d81f4c00ed0760dd))
* **sync:** resolve second review round against upstream sources ([613d0ce](https://github.com/robertbaker/spoolsync/commit/613d0ce0ab83afab7cf72e442a8f888c526236d5))
* **sync:** stop stale plans and unsafe values reaching services ([14ad61d](https://github.com/robertbaker/spoolsync/commit/14ad61d2b169ae82c193e990e4522d1ea2f8b345))
* **sync:** stop watch hanging and ease finish/material conflicts ([1dc6228](https://github.com/robertbaker/spoolsync/commit/1dc62285ecb493d7228c3a44c528c7e53c25860f))

## [0.5.0](https://github.com/robertbaker/spoolsync/compare/spoolsync-cli-v0.4.0...spoolsync-cli-v0.5.0) (2026-11-07)

### Features

* **load:** abort Spoolman requests when a fetch is cancelled or times out ([26c9f56](https://github.com/robertbaker/spoolsync/commit/26c9f56e1ffa49e3cac699377a8f8e53785ba7ac))
* **spoolsync-cli:** require Node.js 22 or later ([4ae92e9](https://github.com/robertbaker/spoolsync/commit/4ae92e99ed2259093715f23f671db748c36bbdf9))
* **ux:** busy/cancel fetches, empty states, shared offsets and picker polish ([ae83929](https://github.com/robertbaker/spoolsync/commit/ae8392959bad1ce6e541f02646a0ec00c4db2b75))
* **ux:** replace window.confirm with a shared dialog, save Spoolman only after a passing test ([e1aa2a1](https://github.com/robertbaker/spoolsync/commit/e1aa2a15de35345101b11ebf03c3f95e7c9716ff))
* **ux:** stepper follows scroll, consistent persistence copy, destructive Unload all, tile busy pill ([46ee22b](https://github.com/robertbaker/spoolsync/commit/46ee22b99086b9b032abf3bf6a5cf698f20ad58c))

### Bug Fixes

* **core:** define the vendor collator used by reorder sorting ([514ec91](https://github.com/robertbaker/spoolsync/commit/514ec91435d50cb5fddbf4de1fc1deee7f8e1dca))
* **ux:** keep Continue focusable and let error toasts be read ([70a7e1e](https://github.com/robertbaker/spoolsync/commit/70a7e1e92685c72f419fb47cd46d08a529ba0617))
* **ux:** label and explain the Bambuddy and FilamentDB fetch forms ([88031f5](https://github.com/robertbaker/spoolsync/commit/88031f5a30310b7e6e7f63683f4e3d3ec4a45dda))

### Performance Improvements

* bucket duplicate detection and cache read-only matches ([4f7d24e](https://github.com/robertbaker/spoolsync/commit/4f7d24e6d7f91e2d5f959d2433244c22b6d6c48e))
* **core:** load API responses without a JSON text round trip ([f1f0ca2](https://github.com/robertbaker/spoolsync/commit/f1f0ca22c2355f048576f985078c3c4d5a833c3b))
* **core:** score match pairs without building reasons and prune exactly ([096ab64](https://github.com/robertbaker/spoolsync/commit/096ab6408868d67e213159715a6d20fc36a0c478))
* **core:** sort with shared collators and precomputed keys ([46ff6ee](https://github.com/robertbaker/spoolsync/commit/46ff6eec290352c3eefe528c0c855c899a1aac98))
* **i18n:** download only the active language ([c42d712](https://github.com/robertbaker/spoolsync/commit/c42d7125a004d356e24949348d483e5fb92401d8))
* load the palette, shortcuts list, saved-data and changelog dialogs on first use ([3a9e705](https://github.com/robertbaker/spoolsync/commit/3a9e705233f1ace7a58f38d0c4263bf50d36b1da))
* **load:** lazy label printing and skip data recompute on presentation changes ([47f3973](https://github.com/robertbaker/spoolsync/commit/47f397339b4fe94a6b177ec8ae3d867407710129))
* **spoolman:** fetch remaining inventory pages concurrently ([7b13511](https://github.com/robertbaker/spoolsync/commit/7b1351188e26f87b91857085235f5c1e1c1bd92a))
* **sync:** cache group comparisons, batch decisions, chunk "Show all" ([edc1dd7](https://github.com/robertbaker/spoolsync/commit/edc1dd748811c5cb8f959b2946e6c68834cb79da))
* **sync:** cheap undo snapshots, skip unchanged matching, focus empty state ([0019c32](https://github.com/robertbaker/spoolsync/commit/0019c32a4b08671e5f9099a527c7dd62612edb35))

## [0.4.0](https://github.com/robertbaker/spoolsync/compare/spoolsync-cli-v0.3.0...spoolsync-cli-v0.4.0) (2026-11-04)

### Features

* **adapters:** maximize supported fields and features per provider ([009c527](https://github.com/robertbaker/spoolsync/commit/009c527cf59f8b58fd70a27fc7fa4b15e8671fa4))
* add shared display units module ([57ad918](https://github.com/robertbaker/spoolsync/commit/57ad918ace2926b9fa6cb82acfd0f082976cc25f))
* **affiliates:** implement structured affiliate program registry ([e08a923](https://github.com/robertbaker/spoolsync/commit/e08a923e46e7afb6e66f0f9a4479e82dc0775295))
* **cleanup:** data normalization engine, Load panel, plan integration, and CLI options ([f4e120f](https://github.com/robertbaker/spoolsync/commit/f4e120fbe7a45830a3f69e706f9c06c2bbab7506))
* **cli:** add --filament-db and --filament-db-url ([1c93b26](https://github.com/robertbaker/spoolsync/commit/1c93b2673229ea488abc9604ced33b5e6a1d7933))
* **core:** add Filament DB adapter ([54d8801](https://github.com/robertbaker/spoolsync/commit/54d88012e7140907ab4a248753fcbe9266dc635f))
* **load:** spool detail drawer, saved table views, and smart reorder list ([2fcddec](https://github.com/robertbaker/spoolsync/commit/2fcddec0a524d812be8cb4c026685f254e382136))
* **load:** tile picker with a shared detail pane and Spoolman connect in the guide ([8882c4f](https://github.com/robertbaker/spoolsync/commit/8882c4fe2b9bbd2401dabb020193a94e43c999cc))
* reference snapshots, rollback files, drying guide, color finder and CLI checks ([1bd1c52](https://github.com/robertbaker/spoolsync/commit/1bd1c52a915254fdfe0a0cedfbca6b0737c8e4e5))
* **reference-data:** implement catalog matching and resilient caching ([56df4f0](https://github.com/robertbaker/spoolsync/commit/56df4f09839fafc679f621aeba03206268535bf9))
* **reference:** add OpenPrintTag as a snapshot-only provider ([a3c648f](https://github.com/robertbaker/spoolsync/commit/a3c648f5ef6524595f7c2f51af6a3bedd7cbc980))
* **reference:** add OpenPrintTag database preset and converter ([6f2e1f9](https://github.com/robertbaker/spoolsync/commit/6f2e1f93d3f791fb94e0a5b5eca8a34cd438072d))
* **sidebar:** merge theme and accent controls, logo expands the rail ([585d198](https://github.com/robertbaker/spoolsync/commit/585d19880c486a296c80f709c15c438144962f5e))
* **spoolman:** enable direct server connection ([688d497](https://github.com/robertbaker/spoolsync/commit/688d4970d3d549e36aeef539fa4e7bf3eccfdf6f))
* **ui:** accent palettes, styled dropdowns, saved-settings layout, credits fix ([c153aae](https://github.com/robertbaker/spoolsync/commit/c153aaeb34319d66c4e9b58f73f63bc73a9f5b84))
* **ui:** add Spool, SpoolHoarder, SpoolMaster and SpoolKeep service logos ([79528cd](https://github.com/robertbaker/spoolsync/commit/79528cd358b4cd4e7aa87f31b2c16580db0df023))
* **ui:** show sidebar scrollbar only while scrolling ([931d6ac](https://github.com/robertbaker/spoolsync/commit/931d6ac4848cfc59df6661673fbdf574a944f0eb))
* **web:** list Filament DB with its logo ([2631eef](https://github.com/robertbaker/spoolsync/commit/2631eef07f9b5e3cdbb9452ce3105f0d107968cf))

### Bug Fixes

* clear type errors and skip fields a CSV origin cannot carry ([55cd0ce](https://github.com/robertbaker/spoolsync/commit/55cd0ce9fdd51c0059f92d21babf6825d10b9ec1))
* **cli:** treat --filament-db-url as a connection for --watch and --restore-rollback ([576fb09](https://github.com/robertbaker/spoolsync/commit/576fb098e60514e7d917e6dbd8e2775eba3db070))
* **docs:** emit blank lines around the services table so formatting keeps it stable ([be645be](https://github.com/robertbaker/spoolsync/commit/be645be2894173cc1d56a63e35f439d235938b15))

## [0.3.0](https://github.com/robertbaker/spoolsync/compare/spoolsync-cli-v0.2.0...spoolsync-cli-v0.3.0) (2026-11-03)

### Features

* add SpoolMaster, Spool Hoarder, Spool, and SpoolKeep sources ([351dac8](https://github.com/robertbaker/spoolsync/commit/351dac8a80e9ae9f7edc8163d7058a31c89cb710))
* chart by material, remembered chart settings, and watch --quiet ([5ae19f3](https://github.com/robertbaker/spoolsync/commit/5ae19f37b8ac91a95315e9f7d246fcc85f84ac22))
* **cli:** add --export-csv to write every loaded spool to one CSV ([349f59e](https://github.com/robertbaker/spoolsync/commit/349f59e3d234b60cae181b24b4ee6c542102af41))
* **cli:** add --summary, friendlier errors, and Windows output safeguards ([12bbc4e](https://github.com/robertbaker/spoolsync/commit/12bbc4ef6ba16aea2e9e0c74309ba46d95510ca5))
* combined CSV export, recent-first services, and sample data ([c556658](https://github.com/robertbaker/spoolsync/commit/c556658abe91680ec7a51af473a9833026396874))
* connection settings in Load panels, download-all, windowed differences ([83dc277](https://github.com/robertbaker/spoolsync/commit/83dc27708e08c1a7212588c78749c4edcec58ef7))
* **load:** duplicate finder, change tracking with watchlist, and health checks ([061904b](https://github.com/robertbaker/spoolsync/commit/061904b8de46b0aba7c0bbc8041bca931fd9b562))
* **load:** import previews and a shareable sample link ([fc5cf30](https://github.com/robertbaker/spoolsync/commit/fc5cf30b0457a352e674b5269eeaaec9c533f356))
* **load:** print spool labels, add trend and cost charts, and make the site installable ([df70529](https://github.com/robertbaker/spoolsync/commit/df70529804141c23a9db0bc237fc24a1ce68fb71))
* **load:** single drop zone, collapsible services, and Continue bar ([546b595](https://github.com/robertbaker/spoolsync/commit/546b595255fbb830e2f0b3fffc3494e1f2aaff8e))
* move settings between browsers, opt-in auto-fetch, and --show-config ([aacd1db](https://github.com/robertbaker/spoolsync/commit/aacd1db7181ad42be3a54c1a6bcc78790a6ea316))
* per-service totals on Load, plus CLI --config and --completion ([8e8057f](https://github.com/robertbaker/spoolsync/commit/8e8057fa09eb1bbd204c1e864ac227fcb4eee44f))
* remaining-filament chart, CLI --watch, and real-shell completion tests ([93663bf](https://github.com/robertbaker/spoolsync/commit/93663bf984f464cf5af9d5463b6fe1530cf874a9))
* remember settings in the browser and in an optional CLI settings file ([1b41795](https://github.com/robertbaker/spoolsync/commit/1b4179541ef87142a2cb0eda0a7ac49ab60a4813))
* remove the Connections page and rewrite the guided tour ([aa6c20f](https://github.com/robertbaker/spoolsync/commit/aa6c20fea7989846a653aa3730e1e103ff2255e7))
* running-low stock, sortable table, color chart, reorder list, --reorder ([f1eaaee](https://github.com/robertbaker/spoolsync/commit/f1eaaeef3d28e54dc69384310b9ede2104a8fd24))
* **spoolsync-cli:** add --format json reports and a --watch change diff ([8b1c5d3](https://github.com/robertbaker/spoolsync/commit/8b1c5d3d74646fae6bf5ed9f0f4129ceb1c1dc95))
* **spoolsync-cli:** save --format json with --save-config ([db761a2](https://github.com/robertbaker/spoolsync/commit/db761a28a100477b086267c31871939dec268f53))
* **sync:** answer possible matches in bulk and mark Connect optional ([51e74e3](https://github.com/robertbaker/spoolsync/commit/51e74e39c6c7a625e8ac1c79174786b38d85d65c))
* **sync:** keep keyboard focus in the matches list after answering ([5c2d0e1](https://github.com/robertbaker/spoolsync/commit/5c2d0e1899aaa98aed34d2573b361ca323352d4d))
* **sync:** match review queue, pair comparison, and plan preview with CLI command ([5fb4d8e](https://github.com/robertbaker/spoolsync/commit/5fb4d8e079caef5f771ba9960708e8008f53c036))
* **sync:** show pending matches in the sticky bar ([82ea628](https://github.com/robertbaker/spoolsync/commit/82ea6283a4f64422a7686f45b4e8b5530de2c290))
* **sync:** sticky "changes ready" bar with a jump to Apply ([9659329](https://github.com/robertbaker/spoolsync/commit/96593293cba1945c6ac0adcdea2df254d45c8d02))
* **sync:** undo and redo answers to possible matches ([327ea09](https://github.com/robertbaker/spoolsync/commit/327ea09bc92f3b8d08100af3a6b52f884331dbe3))
* **ui:** brand chart, Sync overview, print, shortcuts help, plan summary ([9c6f7e0](https://github.com/robertbaker/spoolsync/commit/9c6f7e07f57d8a7e17d208ff3bb3f9aa8464f8b2))
* **ui:** lead with Load on the home page and compact the Continue bar ([1d12d18](https://github.com/robertbaker/spoolsync/commit/1d12d18c48d04379c3b0a493d21cf2bc548a859a))
* **ui:** reset saved match answers and unload all services ([41522f7](https://github.com/robertbaker/spoolsync/commit/41522f713d74e76c14b6beb56872d1c4adebf20b))
* **ui:** slash shortcuts, remembered panels, and a leaner page weight ([2aaf1ec](https://github.com/robertbaker/spoolsync/commit/2aaf1ec4404d8e66dfeb04333c1063a92072a66b))
* version and changelog in the footer, Sync undo, CLI settings export ([35cd614](https://github.com/robertbaker/spoolsync/commit/35cd614af23cf798512db1a6bc57b4edb3b484c4))

### Bug Fixes

* **a11y:** move Unload out of panel summaries and add axe checks ([780c165](https://github.com/robertbaker/spoolsync/commit/780c1652d9670093910f51fc506358a3821f46ab))

## [0.2.0](https://github.com/robertbaker/spoolsync/compare/spoolsync-cli-v0.1.2...spoolsync-cli-v0.2.0) (2026-10-28)

### Bug Fixes

* **sync:** retain completed write logs across apply failures ([3aa6df2](https://github.com/robertbaker/spoolsync/commit/3aa6df2bb5c7a9202515f61798aaf530b554f30f))
