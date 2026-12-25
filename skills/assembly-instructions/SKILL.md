---
name: assembly-instructions
description: Makes step-by-step 3D assembly instructions from STL, STEP, 3MF or GLB files, as an interactive web page, a PDF or a video. Use this skill when somebody wants to show how something goes together - "make a guide for how to assemble this", "build instructions for my 3D print", a manual for a kit, furniture or a machine, a wiring guide for a board - or when a project has a guide.json with "format" set to "assembly-guide".
license: Apache-2.0
compatibility: Needs Node 22 or newer. Pictures, PDF and video also need Chrome and the npm package playwright-core.
---

# Assembly instructions

The npm package `@bk2k/interactive-assembly-guide` makes a guide from a folder with model files. The guide is one text file,
`guide.json`. You write it, and the command checks it and draws it.

1. Install the package in the project, if it is not there yet. It is not on npm yet. The command that installs it from GitHub is in
   https://benjaminkott.github.io/interactive-assembly-guide/llms.txt

2. Read the instructions before you write or change a `guide.json`. They are the full text, and this file does not replace them:

   ```sh
   npx assembly-guide instructions
   npx assembly-guide schema          # every key of guide.json
   ```

3. Put the model files of the assembled product in a folder, then let the command write a draft:

   ```sh
   npx assembly-guide new guide
   ```

4. Correct the draft as the instructions say. Repeat these two until there is nothing left to correct, and open the pictures:

   ```sh
   npx assembly-guide check guide
   npx assembly-guide look guide --out pictures
   ```

5. Give the person the result:

   ```sh
   npx assembly-guide build guide --single guide.html    # one file that opens without a server
   npx assembly-guide sheet guide --out guide.pdf        # to print
   ```
