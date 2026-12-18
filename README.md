# Tombo Royale

Party game multiplayer de obstáculos para navegador, **original**, inspirado no gênero "party royale": até **20 jogadores** por partida, rodadas eliminatórias e só um leva a coroa.

## Como rodar

```bash
npm install
npm start
```

Abra `http://localhost:3000`. Para jogar com amigos na mesma rede, use o IP da máquina (`http://192.168.x.x:3000`). Para jogar pela internet, publique em qualquer host Node com WebSocket (Render, Railway, Fly.io, VPS); a porta vem de `PORT`.

## Modo solo (sem servidor)

Abra `http://localhost:3000/?solo` para jogar contra 19 bots: as mesmas regras do servidor (`shared/room.js`) rodam no navegador. A página estática do modo solo pode ser hospedada em qualquer lugar copiando `public/`, `shared/` e os arquivos `three.module.js` e `three.core.js` (em `lib/`) e definindo `window.TOMBO_SOLO = true` no `index.html`.

## Como funciona uma partida

1. **Jogar** entra na fila pública (sala com até 20). **Criar sala privada** gera um código de 4 letras para chamar amigos.
2. A partida começa sozinha após 20 s, ou quando o anfitrião clica em **Começar agora**. Vagas sobrando são completadas com bots (opcional).
3. Rodadas com cota de classificação até sobrar pouca gente, e então a **Final**:

| Tipo | Regra |
|---|---|
| Corrida | os primeiros ~65% a cruzar a chegada passam; checkpoints ao cair |
| Sobrevivência | cair na gosma elimina; a rodada acaba quando sobra a cota |
| Caça | segure uma bandeira quando o tempo acabar; agarre quem tem uma para roubá-la |
| Time | pinte o piso com a cor do seu time; o time com menos área é eliminado |
| Final | primeiro a pegar a coroa, ou último de pé |

## Mapas (28, cada um gerado por seed: fases, velocidades, posições, faixas e tema de cores mudam a cada partida)

Todos os mapas são criações originais do Tombo Royale. Numa mesma partida nenhum mapa se repete.

As corridas têm dois atos: depois do percurso original vem um segundo trecho com versões mais duras das mesmas mecânicas (pontes mais finas, obstáculos mais rápidos), cerca do dobro do comprimento. As rodadas de corrida duram até 4–5 min, e os mapas de sobrevivência aceleram mais rápido e vão até 95–120 s.

- **Corrida:** Ladeira dos Rolos, Pêndulos do Penhasco, Esteira Maluca, Selva de Catracas, Morro do Melado (a gosma sobe atrás de você), Portas da Sorte, Gangorras e Rolos, Trilha Escondida (só alguns blocos aguentam), Portões do Ritmo, Ventania (ventiladores e cata-ventos), Pista Escorregadia (gelo)
- **Sobrevivência:** Varredor Duplo, Chão Traiçoeiro, Chuva de Bolas, Paredão, Cor Certa, Prato Torto (plataforma que inclina), Rolão Furado (cilindro giratório com buracos)
- **Caça:** Pega-Bandeira, Ilhas da Bandeira
- **Zona:** Rei do Morro, Holofote — classifica quem ficar mais tempo dentro da zona brilhante
- **Time:** Pinta-Chão
- **Final:** Torre da Coroa, Varredor Final, Azulejo Final, Cume da Coroa, Coroa Fujona (só existe uma coroa; quem estiver com ela no fim vence)

Cada mapa tem a própria música, gerada por código a partir do mapa (tom, escala, andamento, timbres e melodia).

## Controles

WASD/setas mover · Espaço pular · E ou botão direito mergulhar · Shift/Q agarrar e arrastar (segure) · F empurrar (derruba quem está na frente) · mouse câmera (clique para travar) · roda zoom · 1–4 emotes · M música. No celular aparecem joystick e botões.

## Arquitetura

- `shared/` roda igual no cliente e no servidor: física (`physics.js`), mapas (`maps.js`), IA dos bots (`bots.js`).
- `shared/room.js`: salas, rodadas e regras; usado pelo servidor e pelo modo solo.
- `server/index.js`: HTTP estático + WebSocket. O servidor manda nas regras (classificação, eliminação, azulejos, bandeiras, pintura, agarrão) e simula os bots; envia snapshots binários a 30 Hz (`shared/net.js`, ~19 bytes por jogador). Quem está com a conexão engasgada pula snapshots velhos em vez de acumular fila.
- `public/`: Three.js. Cada cliente simula o próprio personagem (resposta imediata), envia o estado a 30 Hz (e na hora em que pula/mergulha/empurra) e interpola os outros com atraso adaptativo: mede o atraso e a variação da conexão e fica só o necessário no passado; se um pacote atrasa, prevê o movimento por até 150 ms e corrige suave.
- Latência: escolha a região do servidor mais perto dos jogadores. Do Brasil, no Render, a melhor é a da costa leste dos EUA (Virginia ou Ohio).
- Sincronização: os obstáculos são funções determinísticas do tempo do servidor, então todos os clientes veem a mesma coisa sem trafegar dados de obstáculos.

Limitação conhecida: o movimento é decidido pelo cliente (o servidor só faz checagens básicas, como distância da chegada), então não há proteção forte contra trapaça.

## Testes

```bash
npm run sim                         # 20 bots jogam cada mapa (headless)
node tests/load.js                  # 21 clientes WebSocket: valida o limite de 20 por sala
node tests/e2e.cjs                  # 2 navegadores numa sala privada (Playwright)
node tests/match.cjs                # partida inteira com cliente em piloto automático (/?auto)
```

Variáveis de depuração do servidor: `LOBBY_WAIT` (ms), `FORCE_MAP=<id>`, `FORCE_MODE=race|survival|hunt|team`.

## Modo Pontos (opção da sala)

O anfitrião escolhe **Eliminação** ou **Pontos** e o número de rodadas (3, 5 ou 7). No modo Pontos ninguém é eliminado:
corrida pontua pela colocação, sobrevivência pelo tempo em pé (quem cai volta em 2 s), caça pelo tempo com a bandeira,
times pela colocação do time. A última rodada vale o dobro. Ganha quem somar mais pontos.

## Colocar no ar (Render, grátis)

1. Em [render.com](https://render.com), entre com o GitHub e escolha **New → Blueprint**.
2. Selecione o repositório `tombo-royale`. O Render lê o `render.yaml` e cria o serviço grátis sozinho.
3. Quando terminar, o jogo fica em `https://tombo-royale-XXXX.onrender.com`. Mande o link pros amigos.

No plano grátis o servidor dorme depois de ~15 min sem ninguém; a primeira entrada leva 30–60 s pra acordar.
Durante a partida ele fica acordado (o jogo manda um sinal a cada 4 min por garantia).
