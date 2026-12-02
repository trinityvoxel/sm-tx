const {calendarDate}=require('./event-dates.cjs');
const LISTEN_SM_URL='https://www.visitsanmarcos.com/listen-san-marcos/live-this-week/';
function parseLiveWeek(html,today){
 const events=[];
 const through=new Date(Date.parse(today+'T12:00:00Z')+14*86400000).toISOString().slice(0,10);
  const MONTH_NUMS = {
    JAN:1, FEB:2, MAR:3, APR:4, MAY:5, JUN:6,
    JUL:7, AUG:8, SEP:9, OCT:10, NOV:11, DEC:12,
    JANUARY:1, FEBRUARY:2, MARCH:3, APRIL:4, JUNE:6,
    JULY:7, AUGUST:8, SEPTEMBER:9, OCTOBER:10, NOVEMBER:11, DECEMBER:12
  };

    // Structure: <h3>WEDNESDAY - FEB 25</h3> followed by <div>...</div> blocks containing
    // <div><a href="...">Venue</a> - Act description (time)</div> lines
    const stripTags = s => s
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g,'&').replace(/&apos;/g,"'").replace(/&#x27;/g,"'")
      .replace(/&#xA0;/g,' ').replace(/&nbsp;/g,' ').replace(/&#8211;/g,'–')
      .replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"')
      .replace(/\s+/g,' ').trim();

    const now = new Date(today + "T12:00:00Z");

    // Split HTML by <h3> tags to get day sections
    const sections = html.split(/<h3\b[^>]*>/i);
    for (const section of sections.slice(1)) {
      // Extract header text
      const headerClose = section.toLowerCase().indexOf('</h3>');
      if (headerClose === -1) continue;
      const headerText = stripTags(section.slice(0, headerClose));

      // Must be a day header: "WEDNESDAY - FEB 25" or "WEDNESDAY - JUNE 10"
      const dayMatch = headerText.match(/[A-Z]+DAY\s*[-–]\s*(JAN(?:UARY)?|FEB(?:RUARY)?|MAR(?:CH)?|APR(?:IL)?|MAY|JUN(?:E)?|JUL(?:Y)?|AUG(?:UST)?|SEP(?:TEMBER)?|OCT(?:OBER)?|NOV(?:EMBER)?|DEC(?:EMBER)?)\s+(\d{1,2})/i);
      if (!dayMatch) continue;

      const mon = MONTH_NUMS[dayMatch[1].toUpperCase()];
      const day = parseInt(dayMatch[2]);
      if (!mon || !day) continue;

      const candidates=[now.getUTCFullYear()-1,now.getUTCFullYear(),now.getUTCFullYear()+1]
        .map(year=>`${year}-${String(mon).padStart(2,'0')}-${String(day).padStart(2,'0')}`)
        .filter(date=>calendarDate(date) && date>=today && date<=through);
      const isoDate=candidates[0];
      if(!isoDate)continue;
      const weekday=headerText.match(/(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)/i)?.[1];
      if(weekday && new Intl.DateTimeFormat('en-US',{weekday:'long',timeZone:'UTC'}).format(new Date(isoDate+'T12:00:00Z')).toLowerCase()!==weekday.toLowerCase()) throw new Error('Source weekday/date conflict: '+headerText);

      // Content is everything after </h3> up to the next <h3>
      const content = section.slice(headerClose + 5).split(/<h3>/i)[0];

      // Find all <a> tags with their surrounding div context
      const linkRe = /<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>([\s\S]*?)(?=<(?:a|div|h[1-6])\s|$)/gi;
      let lm;
      while ((lm = linkRe.exec(content)) !== null) {
        const venueName = stripTags(lm[2]).trim();
        const afterText = stripTags(lm[3]).replace(/^[\s\-–\u00A0]+/, '').trim();

        if (!venueName || venueName.length < 2) continue;
        if (!afterText || afterText.length < 3) continue;

        // Extract time "(7pm)", "(7:30pm)", "(10pm)"
        const timeMatch = afterText.match(/\((\d{1,2}(?::\d{2})?\s*(?:am|pm))\)/i);
        const time = timeMatch ? timeMatch[1] : null;
        const act = afterText.replace(/\s*\(\d{1,2}(?::\d{2})?\s*(?:am|pm)\)\s*/gi, '').trim();

        if (!act || act.length < 3) continue;

        const name = `${venueName}: ${act}`.slice(0, 150);
        const event = {
          name,
          date_start: isoDate,
          time: time || null,
          venue_name: venueName,
          venue_address: 'San Marcos, TX',
          category: 'music',
          description: act,
          url: LISTEN_SM_URL,
          source: 'scraped',
          cost: null,
          kid_friendly: false,
          pet_friendly: false,
          age_21_plus: false,
        };

        events.push(event);
      }
    }

 return events;
}
module.exports={parseLiveWeek,LISTEN_SM_URL};
