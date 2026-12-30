# LEARN: paano ginawa ang Wrenn v2

Isang bahagi bawat step. Sabihin mo lang "quiz me" at isa-isa kong itatanong ang nasa dulo.

## Step 1: Patunay muna bago gumawa

**Ano ang ginawa:** Tatlong 15 second video tungkol sa Trackr, parehong model. Isa galing sa Wrenn ngayon, isa galing sa Claude Code na diretso, isa galing sa bagong maikling brief. Pinili mo ang bago at ang diretso, kaya tuloy ang plano.

**3 files na dapat kilalanin** (nasa `Projects/wrenn-v2-proof`, wala sa repo):

- `new-template/CLAUDE.md`: ang maikling brief. Ito ang binabasa ng AI bago gumawa.
- `new-template/scene/index.html`: halos walang laman na page. Dito nagsisimula ang AI.
- `tools/new.mjs`: ang nagpapatakbo ng AI, kumukuha ng pictures, at pinapakita sa kanya ang sarili niyang gawa.

**Pinakamahirap na desisyon:** Tanggalin ang mahabang rules at ang ready-made kit. Bakit: sinusunod ng AI ang kahit anong ibigay mo. Kapag 2,500 words ng rules, ligtas pero pare-pareho ang labas. Kapag maikli at matapang, nag-iimbento siya.

**Ano ang puwedeng masira:** Mas matagal (mga 25 minutes) at mas maraming gamit sa plan. Isang produkto pa lang ang nasubukan dito.

**Mga tanong:**

1. Bakit pare-pareho ang mga lumang video ng Wrenn?
2. Bakit kailangang iisang model ang gamit sa tatlong video?
3. Bakit kumukuha ng pictures ang Wrenn para sa AI?

**Mga sagot:**

1. Dahil sa ready-made kit at sa mahabang rules. Iyon ang ginagaya ng AI tuwing gagawa.
2. Para ang brief lang ang naiiba. Kung iba rin ang model, hindi mo alam kung alin ang nagpaganda.
3. Hindi niya nakikita ang page na sinusulat niya. Kapag may pictures, nakikita niya ang mali at naaayos niya.

## Step 2: Ang bagong brief, nasa app na

**Ano ang ginawa:** Claude at ChatGPT ang gumagamit ng maikling brief. Pagkatapos gumawa, tinitingnan ng AI ang pictures ng sarili niyang video, hanggang 3 beses, at inaayos ang pangit. Opus na ang simula ng mga bagong user. Tinatandaan din ng Wrenn ang idea ng huling 5 videos para hindi maulit.

**3 files na dapat kilalanin** (nasa `desktop/`):

- `templates/go-all-out/CLAUDE.md`: ang brief mismo. Kung gusto mong baguhin ang ugali ng AI, dito.
- `src/main/jobs/lookCheck.ts`: ang tatlong ikot ng pagtingin at pag-ayos.
- `src/main/ai/claude.ts`: ang command na nagpapatakbo sa Claude, kasama ang mga bawal.

**Pinakamahirap na desisyon:** Ikulong ang Claude sa folder ng video gamit ang `--restricted`. Dati, kaya niyang magbasa ng ibang files sa computer. Kapalit nito, kailangan ng bagong version ng Claude Code. Kung luma, hihinto ang Wrenn at sasabihin kung bakit. Mas mabuti iyon kaysa tumakbo nang walang kandado.

**Ano ang puwedeng masira:** Mga 20 minutes na ang isang video. Nag-sleep ang laptop sa gitna ng isa at nawala iyon, kaya pinipigilan na ng Wrenn ang sleep habang gumagawa.

**Mga tanong:**

1. Bakit hindi binigay ang bagong brief sa libreng AI?
2. Ano ang nangyayari kapag nasira ng AI ang video habang inaayos niya?
3. Ano ang mangyayari sa user na naka-Sonnet na dati?

**Mga sagot:**

1. Mas mahina ang libreng AI at kailangan niya ang kit at ang step by step.
2. Ibinabalik ng Wrenn ang huling version na gumana. May kopya siya bago ang bawat ikot.
3. Wala. Sonnet pa rin siya. Mga bagong user lang ang nagsisimula sa Opus.

## Step 3: Ituro ang project folder

**Ano ang ginawa:** May button na "Pick a folder". Kinokopya ng Wrenn ang files na nagpapakita ng itsura ng app (styles, page code, pictures, fonts, README) at sinasabi muna kung ilan at kanino mapupunta. Hindi ginagalaw ang folder mo.

**3 files na dapat kilalanin** (nasa `desktop/`):

- `src/main/projectFolder.ts`: ang bantay. Dito nakasulat kung ano ang puwede at ano ang bawal.
- `src/main/pickProject.ts`: ang window kung saan pumipili ng folder. Iyon lang ang tinatanggap na folder.
- `tests/project-folder.spec.ts`: mga pekeng password at pasikot-sikot na links na sinusubukang lumusot.

**Pinakamahirap na desisyon:** Listahan ng PUWEDE ang gamit, hindi listahan ng BAWAL. Kapag may bagong klase ng file na hindi natin naisip, hindi siya kasama. Kapalit nito, minsan may useful na file na naiiwan. Mas okay iyon kaysa may password na nakalusot.

**Ano ang puwedeng masira:** Hindi nababasa ng Wrenn ang laman ng pictures. Kung may password sa loob ng screenshot, hindi niya makikita. Kaya sinasabi ng screen na huwag pumili ng folder na may private na laman.

**Mga tanong:**

1. Bakit binabasa ulit ang bawat file kapag kinokopya na?
2. Bakit nilalaktawan ang lahat ng links sa folder?
3. Bakit hindi puwedeng piliin ang buong Downloads?

**Mga sagot:**

1. Baka nabago ang file pagkatapos mong pumili. Kung ano ang na-check, iyon mismo ang kinokopya.
2. Ang link ay puwedeng tumuro sa labas ng project, kaya puwedeng makuha ang files na hindi mo pinili.
3. Hindi iyon project. Maraming personal na files doon, gaya ng ID o bank statement.

## Step 4: Tatlong idea muna

**Ano ang ginawa:** Bago gawin ang buong video, gumagawa muna ang AI ng 3 magkakaibang idea, may isang totoong frame bawat isa. Pipili ka, o "Pick for me", o "Show 3 new ones" nang isang beses. Puwede ring i-skip, at puwedeng patayin sa Settings.

**3 files na dapat kilalanin** (nasa `desktop/`):

- `src/main/jobs/ideasFirst.ts`: ang buong usapan. Gawa ng ideas, tanong sa user, tapos isulat ang napili sa brief.
- `src/main/jobs/ideasText.ts`: ang utos sa AI, at ang paglilinis ng sagot niya.
- `src/renderer/src/screens/PickIdea.tsx`: ang screen kung saan ka pumipili.

**Pinakamahirap na desisyon:** Isang frame lang bawat idea, hindi maikling video. Mga 3 minutes lang ito at kitang-kita na ang pagkakaiba. Kung mini video, tatlong beses ang hintay at gastos sa plan.

**Ano ang puwedeng masira:** Naghihintay ang Wrenn ng sagot mo. Kung nag-crash ang screen habang naghihintay, walang sasagot. Kaya siya na ang pumipili kapag ganoon, para may video ka pa rin.

**Mga tanong:**

1. Ano ang mangyayari kapag pumalya ang paggawa ng ideas?
2. Bakit bagong folder ang gamit ng ikalawang tatlo?
3. Bakit nililinis ang pangalan ng idea bago ipakita?

**Mga sagot:**

1. Diretso na sa video, walang ideas. Hindi puwedeng mawala ang video dahil lang sa dagdag na feature.
2. Para buo pa ang unang tatlo kung pumalya ang bago.
3. Galing iyon sa AI, at nakabasa ang AI ng files at website. Content lang dapat iyon, hindi code o utos.

## Step 5: Fix this

**Ano ang ginawa:** Sa tapos na video, puwede kang magpabago ng isang bagay lang: Faster, Bigger text, New opening, Change this scene, Different music, o isang linya mo. Bagong video ang lalabas, at nandoon pa rin ang luma. Isang tap lang pabalik.

**3 files na dapat kilalanin** (nasa `desktop/`):

- `src/main/jobs/fix.ts`: ang buong trabaho. Ibinabalik ang scene ng version na iyon, inuutusan ang AI, tapos ikinukumpara ang frames.
- `src/main/jobs/kept.ts`: ang tinatabi ng Wrenn sa bawat version, sa folder na hindi abot ng AI.
- `src/renderer/src/components/FixThis.tsx`: ang mga button sa Done screen.

**Pinakamahirap na desisyon:** Hindi tayo naniniwala sa AI kapag sinabi niyang "isang scene lang ang binago ko". Kinukunan ng Wrenn ng picture ang ibang scenes bago at pagkatapos. Kapag may naiba, hindi gagamitin ang gawa. Sa totoong 30 second na video, 0 pixel ang nagbago sa ibang scenes.

**Ano ang puwedeng masira:** Pagkatapos ng 30 araw, binubura ang working files para hindi mapuno ang laptop. Hindi na puwedeng i-"Fix this" ang video na iyon, pero puwede pa ring i-edit. Sinasabi iyon ng screen.

**Mga tanong:**

1. Bakit bagong file ang bawat version, at hindi pinapalitan ang luma?
2. Bakit naghihintay muna ang Wrenn kapag nag-cancel ka tapos nag-try agad?
3. Bakit may "hash" sa pangalan ng naka-save na AI voice?

**Mga sagot:**

1. Para walang mawala. Kung mas gusto mo ang luma, nandoon pa siya.
2. Baka humihinto pa ang una. Kung sabay sila sa iisang folder, magkakagulo ang files.
3. Ang hash ay parang fingerprint ng script. Kapag pareho ang fingerprint, nabasa na ito ng ElevenLabs, kaya hindi na babayaran ulit.

## Step 6: Music na may hugis

**Ano ang ginawa:** Pinapakinggan muna ng Wrenn ang kanta bago gumawa ng video: nasaan ang beat, ang tahimik, at ang pinakamalakas na bagsak. Ibinibigay niya ang mapa na iyon sa AI, kaya sumusunod ang scenes sa kanta. May 5 bagong libreng kanta rin.

**3 files na dapat kilalanin** (nasa `desktop/`):

- `src/main/audio/songMap.ts`: ang nagbabasa ng kanta at gumagawa ng mapa.
- `src/main/audio/index.ts`: ang pumipili ng kanta at ng parte nito na gagamitin.
- `src/main/jobs/showreelBrief.ts`: dito sinasabi sa AI kung paano gamitin ang mapa.

**Pinakamahirap na desisyon:** Hindi natin pinipilit ang lahat ng kanta sa iisang bilis. Ang kanta ang nasusunod, at ang video ang umaayon. Mas natural pakinggan, pero kailangang mapili ang kanta bago magsimula ang AI.

**Ano ang puwedeng masira:** May mga kantang nag-iiba ang bilis habang tumutugtog (halimbawa "Static Shoes"). Walang malinaw na mapa ang mga iyon, kaya hindi sila pinipili para dito.

**Mga tanong:**

1. Bakit parang "flat" ang mga kanta dati kahit may malakas silang parte?
2. Bakit may saglit na tahimik bago ang malaking bagsak?
3. Ano ang mangyayari sa beat kapag pinalitan mo ang music gamit ang "Fix this"?

**Mga sagot:**

1. Intro lang ng kanta ang laging natutugtog. Hindi umaabot ang video sa magandang parte.
2. Mas malakas ang dating ng bagsak kapag galing sa tahimik.
3. Nakatago ang oras ng beats at ng bagsak ng unang kanta. Doon iniaayon ang bagong kanta, dahil hindi na gagalaw ang scenes.

## Step 7: Buhay ang app

**Ano ang ginawa:** May "Make it for me" na sa Home. Magbigay ka lang ng link, folder o files, at Wrenn na ang pipili ng template, size, haba at vibe. Gumagalaw ang samples sa Home kapag tinapat mo ang mouse. Habang ginagawa ang video, nakikita mo na ang totoong frames nito. Sa "Fix this", may picture na ang bawat scene.

**3 files na dapat kilalanin** (nasa `desktop/`):

- `src/shared/suggest.ts`: ang mga simpleng rule ng hula ng Wrenn. Walang AI dito.
- `src/renderer/src/screens/QuickStart.tsx`: ang screen ng "Make it for me".
- `src/main/jobs/pictures.ts`: ang kumukuha ng frames habang gumagawa pa ang AI.

**Pinakamahirap na desisyon:** May sariling sagot ang "Make it for me", hiwalay sa Templates. Noong iisa pa lang sila, binubura ng hula ng Wrenn ang mga pinili mo na sa Templates.

**Ano ang puwedeng masira:** Habang nagsusulat pa ang AI, puwedeng sira pa ang page. Kapag ganoon, walang picture sa oras na iyon, pero tuloy pa rin ang video.

**Mga tanong:**

1. Bakit hindi AI ang gumagawa ng hula?
2. Ano ang mangyayari sa pinili mo kapag nagdagdag ka pa ng files?
3. Bakit isang video lang ang gumagawa ng lahat ng picture ng scenes?

**Mga sagot:**

1. Libre at agad ang sagot ng simpleng rules. Hindi mo na kailangang maghintay, at nababago mo naman ang lahat.
2. Hindi ito gagalawin. Ang mga hindi mo pinili lang ang puwedeng magbago.
3. Noong tig-isang video ang bawat picture, 13 ang sabay na naglo-load, kaya may mga naiwang blangko.
