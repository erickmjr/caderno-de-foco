# Caderno de foco

App pessoal de foco e estudos para duas pessoas, cada uma com seu login e seus dados. Tem timer Pomodoro que se ajusta à energia do dia, um único "próximo passo" escolhido entre tarefas e revisões, tarefas com prioridade e esforço, matérias com meta semanal de horas, provas e prazos, revisão espaçada (1, 7 e 30 dias), hábitos e revisão semanal.

A IA roda no seu PC, pelo OpenCode. Ela divide tarefas em passos pequenos e escreve perguntas de revisão ativa. No celular, ou com o OpenCode desligado, o app funciona normalmente, só sem os botões de IA.

Stack: React 18, TypeScript, Vite, Firebase (Authentication, Firestore e Hosting) e OpenCode 1.19.

## Arquitetura

```
src/
  domain/           regras puras: datas, revisão espaçada, próximo passo, estatísticas (com testes)
  application/      portas: AuthService, DataGateway, AiProvider (contratos, sem implementação)
  infrastructure/
    firebase/       adapters de Auth e Firestore
    ai/             adapter do servidor do OpenCode
    memory/         adapters em memória para o modo demonstração
  ui/               React: telas, timer, estado
  main.tsx          raiz de composição, o único lugar que escolhe as implementações
```

A regra é que as dependências só apontam para dentro. `domain` não importa nada, `application` só conhece `domain`, e `ui` fala com as portas. Trocar o Firebase por DynamoDB, ou o OpenCode por outro provedor, é escrever um adapter novo e mudar uma linha em `main.tsx`. O modo demonstração prova isso, porque roda a interface inteira com adapters em memória.

### Dados no Firestore

Tudo fica dentro do usuário, um documento por item:

```
users/{uid}/tasks/{id}       users/{uid}/subjects/{id}    users/{uid}/exams/{id}
users/{uid}/topics/{id}      users/{uid}/habits/{id}      users/{uid}/sessions/{id}
users/{uid}/weeks/{segunda}  users/{uid}/meta/settings
```

As regras em `firestore.rules` só deixam cada pessoa ler e escrever em `users/{seu uid}`. O app assina só as sessões das últimas 12 semanas, então abrir o app não lê o histórico inteiro.

## Rodar sem Firebase (para conhecer)

```bash
npm install
npm run dev:demo
```

Abra http://localhost:5173 e entre com qualquer e-mail. Os dados ficam só na memória e somem ao recarregar.

## Configurar o Firebase

Precisa de Node 20 ou mais novo e de uma conta Google.

1. Em https://console.firebase.google.com, crie um projeto. O Google Analytics é opcional.
2. Em Configurações do projeto, na seção Seus apps, adicione um app Web. Copie os valores do objeto `firebaseConfig`.
3. Na pasta do projeto, copie `.env.example` para `.env` e cole cada valor na variável correspondente.
4. Em Authentication, clique em Começar e ative o provedor E-mail/senha.
5. Ainda em Authentication, na aba Usuários, use Adicionar usuário para criar as duas contas (a sua e a da Bianca). O app não tem tela de cadastro de propósito.
6. Em Authentication, na aba Configurações, procure Ações do usuário e desmarque a criação de contas (sign-up), se a opção aparecer. Isso impede que alguém crie conta usando a chave pública do app.
7. Em Firestore Database, crie o banco em modo de produção. Escolha a região `southamerica-east1` (São Paulo), porque a região não pode ser trocada depois.
8. Instale a CLI e ligue a pasta ao projeto:

```bash
npm install -g firebase-tools
firebase login
firebase use --add        # escolha o projeto criado e dê o apelido default
firebase deploy --only firestore:rules
```

9. Rode localmente com `npm run dev` e entre com uma das contas criadas.
10. Para publicar, rode `npm run deploy`. O endereço fica em `https://ID-DO-PROJETO.web.app` e já vem autorizado no Authentication.

Quem esquecer a senha usa "Esqueci a senha" na tela de entrada, e o link chega por e-mail.

### Custos

O plano gratuito Spark cobre com folga o uso de duas pessoas: 50 mil leituras e 20 mil escritas por dia no Firestore, e 10 GB de armazenamento e 360 MB por dia de transferência no Hosting. Login por e-mail e senha não é cobrado. Nada aqui exige o plano pago.

## Ligar a IA no PC (OpenCode)

1. Instale o OpenCode: `npm install -g opencode-ai`. Testado com a versão 1.19.6.
2. Configure um modelo no OpenCode do jeito que preferir, com um provedor na nuvem ou com um modelo local via Ollama. Abra `opencode` uma vez e confira se ele responde.
3. Inicie o servidor pela pasta `opencode/` deste projeto, que tem um `opencode.json` negando todas as ferramentas (ler arquivos, editar, rodar comandos, acessar a web). Para a IA do app, o OpenCode só conversa.

```powershell
# Windows
.\opencode\iniciar-ia.ps1 -Senha "uma-senha-forte" -Site "https://ID-DO-PROJETO.web.app"
```

```bash
# Linux ou macOS
./opencode/iniciar-ia.sh uma-senha-forte https://ID-DO-PROJETO.web.app
```

4. No app, clique em "IA desligada" no topo, digite a mesma senha e salve. O indicador muda para "IA ligada".
5. Se quiser um modelo específico, preencha o campo Modelo no formato `provedor/modelo`, por exemplo `ollama/llama3.2`. Em branco, vale o modelo padrão do seu OpenCode.

### Como a IA fica segura

O servidor escuta só em `127.0.0.1`, então nenhum outro aparelho da rede alcança o OpenCode. O `--cors` aceita apenas o endereço do app e o localhost, e outros sites não conseguem ler as respostas. A senha de `OPENCODE_SERVER_PASSWORD` fica guardada só no navegador do PC, nunca no código publicado. Cada pedido abre uma sessão com permissão negada para todas as ferramentas, essa sessão é apagada logo depois da resposta, e o `opencode.json` da pasta nega tudo de novo como segunda camada.

### Se a IA não ligar

Versões recentes do Chrome podem pedir permissão para o site acessar dispositivos da rede local na primeira vez. Permita. O Safari costuma bloquear o acesso de uma página https a `http://127.0.0.1`. Nesse caso use Chrome ou Edge, ou rode o app localmente com `npm run dev`. Se aparecer "Senha da IA incorreta", confira se a senha no app é igual à que você passou ao script.

## Testes

```bash
npm test
```

Os testes cobrem as regras do domínio (datas, revisão espaçada, ordem do próximo passo e estatísticas). Para a interface, `npm run dev:demo` deixa você usar tudo sem tocar no Firebase.

## Ideias para evoluir

O adapter do OpenCode ainda não tem testes. Um bom exercício é testá-lo com `fetch` falso, cobrindo resposta estruturada, resposta em texto com bloco de código, erro 401 e tempo esgotado. Outro é transformar o app em PWA, para instalar no celular e receber o aviso do fim da pausa com a tela bloqueada. Um terceiro é um resumo semanal por e-mail com Cloud Functions, que exige o plano Blaze, e aí vale pensar onde essa regra mora para não vazar Firebase para dentro do domínio.
