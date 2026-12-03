# Bioluminescent Stargazer Lily

An immersive, procedurally generated 3D Stargazer lily featuring luminous multicolored petals, intricate particle systems, custom GLSL shaders, and organic animation.

Built with **Next.js, React, Three.js, and React Three Fiber**, this project explores generative 3D graphics through procedural geometry, shader-based materials, and real-time visual effects.

## Overview

The experience presents a single bioluminescent Stargazer lily emerging from a completely black environment. Its six procedurally constructed petals feature an iridescent palette of emerald, turquoise, electric blue, violet, lavender, magenta, coral, and gold.

Rather than using a pre-rendered flower model, the flower is generated programmatically using custom geometry, particle distributions, and shader-driven visual effects.

## Features

- **Procedural 3D Petals:** Six individually generated petals with curved geometry, folds, flared surfaces, ruffled edges, and pointed tips.
- **Layered Particle Systems:** Thousands of particles create glowing surface textures, sparkling details, and luminous petal edges.
- **Custom GLSL Shaders:** Vertex and fragment shaders control particle appearance, petal materials, gradients, and lighting effects.
- **Bioluminescent Color Palette:** Iridescent transitions between emerald, turquoise, blue, violet, magenta, coral, and gold.
- **Organic Animation:** Subtle petal movement, edge ripples, flower sway, rotation, and breathing effects.
- **Detailed Flower Anatomy:** A luminous throat, six golden-orange stamens, pollen particles, a curved pistil, and a three-lobed stigma.
- **Ambient Particles:** Floating particles add depth and atmosphere to the surrounding environment.
- **Bloom Post-Processing:** Cinematic glow enhances luminous surfaces and sparkling particles.
- **Interactive Camera:** Damped orbit controls with constrained zoom and disabled panning.
- **Responsive Rendering:** Camera positioning adapts to different screen aspect ratios.

## Technology Stack

| Technology | Purpose |
|---|---|
| Next.js | Application framework |
| React | Component-based interface |
| JavaScript | Application logic |
| Three.js | 3D graphics and WebGL rendering |
| React Three Fiber | React renderer for Three.js |
| @react-three/drei | 3D helpers and controls |
| @react-three/postprocessing | Post-processing effects |
| GLSL | Custom vertex and fragment shaders |
| Tailwind CSS | Styling |

## How It Works

The flower is constructed through several interconnected systems:

1. **Procedural Geometry:** Custom parametric geometry defines the shape and structure of each petal.
2. **Particle Generation:** Deterministic random distributions create surface particles, edge highlights, sparkles, and ambient particles.
3. **Shader Rendering:** Custom GLSL shaders produce luminous gradients, iridescent coloration, and particle effects.
4. **Animation System:** Continuous updates create subtle organic movement across petals, stamens, and particles.
5. **Post-Processing:** Bloom and lighting effects enhance the final bioluminescent appearance.

## Getting Started

### Prerequisites

- Node.js
- npm

### Installation

Clone the repository:

```bash
git clone https://github.com/namal-naeem/animated-generative-flowers.git
```

Navigate to the project directory:

```bash
cd animated-generative-flowers
```

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Starts the development server |
| `npm run build` | Creates a production build |
| `npm run start` | Starts the production server |
| `npm run lint` | Runs ESLint |

## Project Structure

```text
animated-generative-flowers/
├── app/
│   ├── favicon.ico
│   ├── globals.css
│   ├── layout.js
│   └── page.js
├── public/
├── .gitignore
├── eslint.config.mjs
├── jsconfig.json
├── next.config.mjs
├── package.json
├── package-lock.json
└── README.md
```

## License

This project is available for viewing and learning.