const express = require('express');
const puppeteer = require('puppeteer');

const app = express();
app.use(express.json());

const PLACEHOLDER_URL = 'https://shop.hokiindo.co.id/wp-content/uploads/woocommerce-placeholder.webp';
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// ===== SCRAPER FUNCTION =====
async function scrapeSiePortalSimple(sku) {
  console.log('=== Processing SKU:', sku, '===');

  let browser;
  const results = {
    sku: sku,
    url: '',
    title: '',
    description: '',
    images: [],
    imageUrl: PLACEHOLDER_URL,
    success: false,
    error: null,
    duration: 0
  };

  const startTime = Date.now();

  try {
    browser = await puppeteer.launch({
  headless: true,
  args: [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--single-process',
    '--no-zygote'
  ],
  executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/google-chrome-stable'
});


    const page = await browser.newPage();
    await page.setViewport({ width: 1920, height: 1080 });
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');

    const sieportalUrl = `https://sieportal.siemens.com/en-ww/products-services/detail/${sku}?tree=CatalogTree`;
    results.url = sieportalUrl;

    console.log('Navigating to:', sieportalUrl);
    await page.goto(sieportalUrl, {
      waitUntil: 'networkidle0',
      timeout: 30000
    });

    console.log('Page loaded, waiting...');
    await delay(5000);

    // Extract title
    try {
      results.title = await page.$eval('h1', el => el.textContent.trim()).catch(() => '');
      if (results.title) console.log('✓ Title found');
    } catch (e) {}

    // Extract description
    try {
      const desc = await page.$eval('.product-metadata-description', el => el.textContent.trim()).catch(() => '');
      if (desc) {
        results.description = desc;
        console.log('✓ Description found');
      }
    } catch (e) {}

    // Extract images
    console.log('Extracting images...');
    
    const imgTags = await page.$$eval('img', imgs => {
      return imgs
        .map(img => img.src || img.getAttribute('data-src') || img.getAttribute('data-lazy-src'))
        .filter(src => src && src.startsWith('http'));
    });
    
    console.log('Found', imgTags.length, 'img tags');
    
    const jsonLdImages = await page.$$eval('script[type="application/ld+json"]', scripts => {
      const images = [];
      scripts.forEach(script => {
        try {
          const data = JSON.parse(script.textContent);
          if (data.image) {
            if (Array.isArray(data.image)) {
              images.push(...data.image.map(img => typeof img === 'string' ? img : img.url));
            } else {
              images.push(typeof data.image === 'string' ? data.image : data.image.url);
            }
          }
        } catch (e) {}
      });
      return images;
    });
    
    console.log('Found', jsonLdImages.length, 'JSON-LD images');
    
    results.images.push(...imgTags, ...jsonLdImages);
    
    results.images = results.images.map(url => {
      if (url.startsWith('//')) return 'https:' + url;
      if (url.startsWith('/')) return 'https://sieportal.siemens.com' + url;
      return url;
    });
    
    results.images = [...new Set(results.images)];
    
    results.images = results.images.filter(url => 
      url.includes('siemens.com') && 
      !url.includes('icon') && 
      !url.includes('logo') &&
      !url.includes('banner') &&
      !url.includes('favicon') &&
      url.match(/\.(jpg|jpeg|png|webp)$/i)
    );
    
    console.log('Valid images:', results.images.length);
    
    // Format output
    if (results.images.length > 0) {
      results.imageUrl = results.images.join(', ');
      console.log('✓ Images formatted');
    } else {
      results.imageUrl = PLACEHOLDER_URL;
      results.images = [PLACEHOLDER_URL];
      console.log('⚠ Using placeholder');
    }

    results.success = true;

  } catch (error) {
    console.error('✗ Error:', error.message);
    results.error = error.message;
    results.imageUrl = PLACEHOLDER_URL;
    results.images = [PLACEHOLDER_URL];
  } finally {
    if (browser) {
      await browser.close();
      console.log('Browser closed');
    }
  }

  results.duration = Date.now() - startTime;
  return results;
}

// ===== API ENDPOINTS =====

app.get('/', (req, res) => {
  res.json({
    status: 'SiePortal Image Scraper API',
    version: '1.0',
    endpoints: {
      'POST /scrape': 'Scrape single SKU',
      'GET /health': 'Health check'
    },
    usage: 'POST /scrape with body: { "sku": "3SU1400-1AA10-1EA0" }'
  });
});

app.get('/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

app.post('/scrape', async (req, res) => {
  const { sku } = req.body;
  
  if (!sku) {
    return res.status(400).json({ 
      error: 'SKU required', 
      usage: '{ "sku": "3SU1400-1AA10-1EA0" }' 
    });
  }
  
  console.log('\n--- New request for SKU:', sku, '---');
  
  const results = await scrapeSiePortalSimple(sku);
  
  res.json(results);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
});
