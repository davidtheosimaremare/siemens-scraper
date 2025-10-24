const puppeteer = require('puppeteer');

// ===== CONFIGURATION =====
const SKU = 'VALE-2507030'; // Ganti dengan SKU Anda
const SCREENSHOT = true;
const VERBOSE = true;
const PLACEHOLDER_URL = 'https://shop.hokiindo.co.id/wp-content/uploads/woocommerce-placeholder.webp';

// ===== HELPER =====
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// ===== SIMPLE SCRAPER (NO LOGIN) =====
async function scrapeSiePortalSimple(sku) {
  console.log('=== SIEPORTAL SIMPLE SCRAPER ===');
  console.log('SKU:', sku);
  console.log('Starting browser...\n');

  let browser;
  const results = {
    sku: sku,
    url: '',
    title: '',
    description: '',
    images: [],
    imageUrl: '', // For WooCommerce
    success: false,
    error: null,
    duration: 0
  };

  const startTime = Date.now();

  try {
    browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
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

    console.log('✓ Page loaded, waiting for content...');
    await delay(5000);

    // ===== EXTRACT TITLE =====
    try {
      results.title = await page.$eval('h1', el => el.textContent.trim()).catch(() => '');
      if (VERBOSE && results.title) {
        console.log(`\n✓ Title: ${results.title.substring(0, 60)}...`);
      }
    } catch (e) {}

    // ===== EXTRACT DESCRIPTION =====
    try {
      const desc = await page.$eval('.product-metadata-description', el => el.textContent.trim()).catch(() => '');
      if (desc) {
        results.description = desc;
        if (VERBOSE) console.log(`✓ Description: ${desc.substring(0, 100)}...`);
      }
    } catch (e) {}

    // ===== EXTRACT IMAGES =====
    console.log('\n--- Extracting Images ---');
    
    try {
      const imgTags = await page.$$eval('img', imgs => {
        return imgs
          .map(img => img.src || img.getAttribute('data-src') || img.getAttribute('data-lazy-src'))
          .filter(src => src && src.startsWith('http'));
      });
      
      console.log(`  Found ${imgTags.length} img tags`);
      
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
      
      console.log(`  Found ${jsonLdImages.length} JSON-LD images`);
      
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
      
      console.log(`  ✓ Total valid images: ${results.images.length}`);
      
    } catch (e) {
      console.log('  ✗ Error extracting images:', e.message);
    }

    // ===== FORMAT OUTPUT =====
    if (results.images.length > 0) {
      // Join dengan koma untuk WooCommerce
      results.imageUrl = results.images.join(', ');
      console.log(`  ✓ Images formatted for WooCommerce`);
    } else {
      // Gunakan placeholder jika tidak ada gambar
      results.imageUrl = PLACEHOLDER_URL;
      results.images = [PLACEHOLDER_URL];
      console.log(`  ⚠ No images found - using placeholder`);
    }

    if (SCREENSHOT) {
      const screenshotPath = `./screenshot_${sku.replace(/[^a-zA-Z0-9]/g, '_')}.png`;
      await page.screenshot({ 
        path: screenshotPath,
        fullPage: true
      });
      console.log(`\n✓ Screenshot saved: ${screenshotPath}`);
    }

    results.success = true;

  } catch (error) {
    console.error('\n✗ Error:', error.message);
    results.error = error.message;
    
    // Set placeholder on error
    results.imageUrl = PLACEHOLDER_URL;
    results.images = [PLACEHOLDER_URL];
  } finally {
    if (browser) {
      await browser.close();
      console.log('\n✓ Browser closed');
    }
  }

  results.duration = Date.now() - startTime;
  return results;
}

// ===== RUN =====
(async () => {
  const results = await scrapeSiePortalSimple(SKU);

  console.log('\n' + '='.repeat(60));
  console.log('=== RESULTS ===');
  console.log('='.repeat(60));
  
  console.log('\n📦 PRODUCT');
  console.log('SKU:', results.sku);
  console.log('URL:', results.url);
  console.log('Title:', results.title || '(not found)');
  console.log('\nDescription:');
  console.log(results.description || '(not found)');
  
  console.log('\n🖼️  IMAGES');
  console.log('Total:', results.images.length);
  
  if (results.images.length > 0) {
    console.log('\nImages for WooCommerce:');
    console.log(results.imageUrl);
    
    console.log('\nIndividual URLs:');
    results.images.forEach((img, idx) => {
      console.log(`  ${idx + 1}. ${img}`);
    });
  }
  
  console.log('\n📊 STATUS');
  console.log('Success:', results.success);
  console.log('Duration:', (results.duration / 1000).toFixed(2), 'seconds');
  
  if (results.error) {
    console.log('\n❌ ERROR:', results.error);
  }

  // Save to JSON
  const fs = require('fs');
  const filename = `images_${SKU.replace(/[^a-zA-Z0-9]/g, '_')}.json`;
  fs.writeFileSync(filename, JSON.stringify(results, null, 2));
  console.log('\n✅ Saved to:', filename);

  console.log('\n' + '='.repeat(60));
})();
