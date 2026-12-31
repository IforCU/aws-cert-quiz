# DVA-C03 practice exam in Brazilian Portuguese

A free practice exam for the **AWS Certified Developer – Associate (DVA-C03)**: 240 original questions in Brazilian Portuguese, with AWS service names, API calls, parameters and error messages kept in English, as in the real exam.

> Independent project, not affiliated with or endorsed by AWS. All questions are original.

**Live site:** https://leonardo062908.github.io/simulado_aws_developer/

![Full answers screen: a question with a code block, the correct option highlighted, why each option is right or wrong, what you marked and the keyword in the question that points to the answer](docs/screenshot-answers.png)

## What it does

- **Full exam:** 65 questions in 130 minutes, split by the official domain weights (D1 20 · D2 17 · D3 14 · D4 14). Timer, flag for review, and no answers shown while you take it.
- **Quick practice:** pick a domain and/or topic and 10, 20 or 30 questions, at 2 minutes per question.
- **Retry the ones you missed:** after each attempt, retry only the wrong questions, as many rounds as you need. Your first-attempt score is kept.
- **Full answers:** every question with the correct option highlighted and the reason, why each wrong option is wrong, what you marked, the keyword in the question that leads to the answer, and the exam guide skill it covers. Filter by wrong, right or domain. Works on phones.
- **Code in the questions:** IAM policies, SAM templates, SDK snippets and logs are shown in code blocks that scroll on their own, and inline code is set apart from the text.

Your progress stays in your browser (`localStorage`). No account, no backend, no tracking.

## Stack

Plain HTML, CSS and JavaScript: no framework, no build step and no runtime dependencies. Node.js is only used for the validation and test scripts. Deployed to GitHub Pages with GitHub Actions.

## Run locally

```bash
git clone https://github.com/Leonardo062908/simulado_aws_developer.git
cd simulado_aws_developer
npx serve .            # or: python -m http.server 3000
```

Open http://localhost:3000. Opening `index.html` straight from disk does not work: browsers block loading the JSON files over `file://`.

## Question bank

The questions live in `questions/d1-desenvolvimento.json` to `questions/d4-otimizacao.json`, one file per exam domain. Each question names the exam guide skill it covers (`skill`, for example `1.2.3`) and may carry a code block (`code`). Each option has its own explanation: the correct one says why it meets the requirement, and each wrong one says what that service or setting actually does and why it doesn't fit the scenario. The `trigger` field holds the keyword that points to the answer, and `reference` links to the AWS documentation page that backs it. Scope and skills follow the DVA-C03 exam guide, including the AI security task and AI-assisted development.

```bash
node validate.js        # checks the bank: unique IDs, skills and topics, option and answer counts, code blocks, references, an explanation for every option
node test.js            # unit tests for the exam logic, code rendering, the validator and broken links
```

Every question went through an independent review: one reviewer solved it without the answer key, and another opened its reference and settled any doubts. The outcome per question ID, with no answers, is in [docs/revisao.md](docs/revisao.md) (in Portuguese).

Question IDs are permanent: a fixed question keeps its ID, and a removed question retires it.

## License

[MIT](LICENSE)
