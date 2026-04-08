import fs from 'node:fs';
import path from 'node:path';
import { launchChrome, evaluate, sleep, getPageSession } from './cdp.ts';

async function fetchArticle(url: string, headless: boolean = true) {
    if (!url.startsWith('http')) {
        console.error(JSON.stringify({ error: "Invalid URL" }));
        process.exit(1);
    }

    let launched;
    try {
        launched = await launchChrome(url, undefined, undefined, headless);
    } catch (e) {
        console.error(JSON.stringify({ error: `Launch failed: ${String(e)}` }));
        process.exit(1);
    }

    const { cdp } = launched;
    
    try {
        await sleep(3000); // 等待页面初始加载
        
        const session = await getPageSession(cdp, ''); 
        
        // 1. 等待核心内容加载 (微信正文容器 ID 是 js_content)
        let content = "";
        let title = "";
        
        try {
            content = await evaluate<string>(session, `
                (function() {
                    const el = document.querySelector('#js_content');
                    if (!el) return "";
                    // 清理一些干扰元素
                    const noise = el.querySelectorAll('script, style, .qr_code_pc');
                    noise.forEach(n => n.remove());
                    return el.innerText.trim();
                })()
            `);

            title = await evaluate<string>(session, `document.title || ''`);
        } catch (e) {
            console.error(JSON.stringify({ error: `Eval failed: ${String(e)}` }));
        }

        if (!content) {
            // 兜底尝试：如果不是公众号，直接抓取 body 文本
            content = await evaluate<string>(session, `document.body.innerText.trim()`);
        }

        console.log(JSON.stringify({
            url,
            title,
            content: content.slice(0, 8000), // AI 通常处理不了太长，截取核心
            success: !!content
        }, null, 2));

    } finally {
        await cdp.close();
        if (launched.chrome) {
            launched.chrome.kill();
        }
    }
}

const url = process.argv[2];
if (!url) {
    console.error("Usage: bun fetch-article.ts <url>");
    process.exit(1);
}

fetchArticle(url, true).catch(err => {
    console.error(JSON.stringify({ error: String(err) }));
    process.exit(1);
});
