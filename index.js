import { Client, GatewayIntentBits, AttachmentBuilder } from 'discord.js';
import { GoogleGenAI } from '@google/genai';
import { removeBackground } from '@imgly/background-removal-node';
import dotenv from 'dotenv';
import { Buffer } from 'buffer';
import * as fs from 'node:fs';

dotenv.config();

// Define pop culture characters for random selection
const popCultureCharacters = [
    "Darth Vader", "Batman", "Spider-Man", "Goku", "Homer Simpson",
    "Shrek", "Mario", "Master Chief", "Pikachu", "SpongeBob SquarePants",
    "Iron Man", "Wonder Woman", "Lara Croft", "Sonic the Hedgehog",
    "Mickey Mouse", "Terminator", "Yoda", "Indiana Jones", "Harry Potter",
    "Gandalf", "Wolverine", "Deadpool", "Superman", "Captain America",
    "Kratos", "Link from Legend of Zelda", "Samus Aran", "Neo from The Matrix",
    "John Wick", "Jack Sparrow", "Gordon Freeman", "Geralt of Rivia", "Ezio Auditore"
];

// Initialize Discord Client
const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
    ],
});

// Initialize Gemini SDK
const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
});

client.once('clientReady', () => {
    console.log(`Punched in as ${client.user.tag}! Bot is ready.`);
});

client.on('messageCreate', async (message) => {
    if (message.author.bot) return;

    const userPrompt = message.content.toLowerCase();

    // Trigger on specific keywords
    if (userPrompt.includes('pigboost') || userPrompt.includes('open booster') || userPrompt.includes('blobboost')) {

        // Define path to the local character image
        const localImagePath = './character.png';

        if (!fs.existsSync(localImagePath)) {
            await message.reply("⚠️ I'm missing my reference image! Please save the blob figure as `character.png` inside the bot folder.");
            return;
        }

        try {
            const statusMessage = await message.reply("Opening your booster...");

            // 1. Read the local image
            const imageBuffer = fs.readFileSync(localImagePath);
            const base64Image = imageBuffer.toString('base64');

            // 2. Pick a random character
            const randomCharacter = popCultureCharacters[Math.floor(Math.random() * popCultureCharacters.length)];
            console.log(`Selected character: ${randomCharacter}`);

            // 3. Build the prompt with the image inline
            const prompt = [
                {
                    text: `Recreate this exact image but with a completely random outfit based on a random pop culture character. Keep the same pose, head shape and lighting.`
                },
                {
                    inlineData: {
                        mimeType: 'image/png',
                        data: base64Image,
                    },
                },
            ];

            // 4. Generate the new image using Gemini native image generation
            const response = await ai.models.generateContent({
                model: 'gemini-3.1-flash-image-preview',
                contents: prompt,
                config: {
                    responseModalities: ['Text', 'Image'],
                },
            });

            // 5. Extract the generated image from the response parts
            let imageFound = false;
            for (const part of response.candidates[0].content.parts) {
                if (part.inlineData) {
                    const generatedBuffer = Buffer.from(part.inlineData.data, 'base64');

                    // Remove background to get transparent PNG
                    await statusMessage.edit('Polishing your collectible...');
                    const blob = await removeBackground(new Blob([generatedBuffer], { type: 'image/png' }));
                    const transparentBuffer = Buffer.from(await blob.arrayBuffer());

                    const newAttachment = new AttachmentBuilder(transparentBuffer, { name: 'regenerated-character.png' });
                    await statusMessage.edit({
                        content: `Congrats! You got a collectible!`,
                        files: [newAttachment],
                    });
                    imageFound = true;
                    break;
                }
            }

            if (!imageFound) {
                // If no image was returned, show whatever text Gemini sent
                const textParts = response.candidates[0].content.parts
                    .filter(p => p.text)
                    .map(p => p.text)
                    .join('\n');
                await statusMessage.edit(`⚠️ Gemini didn't generate an image this time. It said:\n> ${textParts || 'No response.'}\nTry again!`);
            }

        } catch (error) {
            console.error('Error processing image:', error);

            if (error.status === 429 || (error.message && error.message.includes('429'))) {
                await message.reply("⏳ Whoa there! The Gemini API is rate-limiting us. Please wait a minute and try again.");
            } else {
                await message.reply("BZZZZT! Nothing this time. Try again!");
            }
        }
    }
});

client.login(process.env.DISCORD_TOKEN);
