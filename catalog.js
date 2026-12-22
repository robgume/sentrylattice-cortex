
(function(){
  "use strict";

  var STAGES = [
    { key:"recon", name:"Reconnaissance", verb:"Map the target", color:"var(--recon)", short:"RCN",
      tools:[
        { nm:"Claude-OSINT", tag:"Investigator", desc:"8 skills for recon and leaked-secret discovery.", stars:"3.3k" },
        { nm:"CVE MCP Server", tag:"Analyst", desc:"Looks up CVEs and threat intel live.", stars:"1.8k" },
        { nm:"MCP for Security", tag:"Scanner", desc:"Nmap, SQLMap and FFUF, driven from the console.", stars:"632" },
        { nm:"BloodHound MCP", tag:"Path Finder", desc:"Query Active Directory attack paths in plain English.", stars:"386" },
        { nm:"Shodan MCP", tag:"Searcher", desc:"Searches internet-exposed devices and services.", stars:"198" },
        { nm:"VirusTotal MCP", tag:"Checker", desc:"Official. Checks files, URLs and IPs.", stars:"56" }
      ]},
    { key:"offense", name:"Offensive Operations", verb:"Run the authorized test", color:"var(--offense)", short:"OPS",
      tools:[
        { nm:"HexStrike AI", tag:"Operator", desc:"Runs a full authorized pentest toolbox.", stars:"14.6k" },
        { nm:"Claude-Red", tag:"Red Teamer", desc:"A library of offensive-security skills.", stars:"12.2k" },
        { nm:"Pentest AI Agents", tag:"Squad", desc:"Specialist subagents for authorized tests.", stars:"2.6k" },
        { nm:"Burp AI Agent", tag:"Web Hacker", desc:"Brings AI analysis inside Burp Suite.", stars:"1.6k" },
        { nm:"Kali MCP Server", tag:"Terminal", desc:"Connects the console to a Kali machine.", stars:"901" },
        { nm:"Metasploit MCP", tag:"Exploiter", desc:"Drives the Metasploit framework for you.", stars:"790" }
      ]},
    { key:"reverse", name:"Reverse Engineering", verb:"Take the artifact apart", color:"var(--reverse)", short:"REV",
      tools:[
        { nm:"IDA Pro MCP", tag:"Disassembler", desc:"Work alongside the operator inside IDA Pro.", stars:"13.8k" },
        { nm:"GhidraMCP", tag:"Decompiler", desc:"Reverse binaries with free Ghidra.", stars:"12.3k" },
        { nm:"JADX AI MCP", tag:"Android", desc:"Reads Android apps line by line.", stars:"3.1k" },
        { nm:"WireMCP", tag:"Packet Reader", desc:"Analyses Wireshark traffic live.", stars:"612" },
        { nm:"Binary Ninja MCP", tag:"Analyst", desc:"Connects the console to Binary Ninja.", stars:"493" },
        { nm:"radare2 MCP", tag:"CLI Pro", desc:"The official server for radare2.", stars:"401" }
      ]},
    { key:"code", name:"Code Assurance", verb:"Find the bug first", color:"var(--code)", short:"COD",
      tools:[
        { nm:"Cybersecurity Skills", tag:"Library", desc:"817 security skills in one pack.", stars:"37.7k" },
        { nm:"Trail of Bits Skills", tag:"Auditor", desc:"A top audit firm's own workflows.", stars:"9k" },
        { nm:"Security Review", tag:"Reviewer", desc:"Anthropic's own code-security check.", stars:"7.4k" },
        { nm:"Pentest Agents", tag:"Bounty Hunter", desc:"A bug-bounty agent framework.", stars:"1.5k" },
        { nm:"Bug Bounty Prompts", tag:"Writer", desc:"Evidence-first hunting prompts.", stars:"1.1k" },
        { nm:"Semgrep MCP", tag:"Scanner", desc:"Scans code for known bug patterns.", stars:"687" }
      ]},
    { key:"defense", name:"AI & MCP Defense", verb:"Guard the agent", color:"var(--defense)", short:"DEF",
      tools:[
        { nm:"SkillSpector", tag:"Inspector", desc:"NVIDIA's scanner for risky skills.", stars:"29.9k" },
        { nm:"Promptfoo", tag:"Red Teamer", desc:"Red-teams your own AI apps.", stars:"28.6k" },
        { nm:"garak", tag:"Prober", desc:"Scans LLMs for weak spots.", stars:"10.5k" },
        { nm:"Agent Scan", tag:"Bodyguard", desc:"Snyk's scanner for agents and MCP.", stars:"3.4k" },
        { nm:"MCP Scanner", tag:"Gatekeeper", desc:"Cisco's check for MCP servers.", stars:"1.2k" },
        { nm:"Awesome MCP Security", tag:"Handbook", desc:"The reading list for MCP security.", stars:"756" }
      ]}
  ];

  var COLORVAR = { recon:"--recon", offense:"--offense", reverse:"--reverse", code:"--code", defense:"--defense" };
  function esc(s){ return String(s).replace(/[&<>"]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];}); }
  function initial(nm){ return nm.replace(/[^A-Za-z0-9]/g,"").slice(0,2).toUpperCase(); }
  function ghSearch(nm){ return "https://github.com/search?q="+encodeURIComponent(nm)+"&type=repositories"; }

  // pipeline nodes
  var pipe = document.getElementById("pipe");
  STAGES.forEach(function(s,i){
    var n = document.createElement("div");
    n.className = "node";
    n.setAttribute("data-key", s.key);
    n.innerHTML =
      '<div class="dot" style="color:'+s.color+';border-color:'+s.color+'">'+s.short+'</div>'+
      '<div class="step">STAGE 0'+(i+1)+'</div>'+
      '<div class="nm">'+esc(s.name)+'</div>'+
      '<div class="vb">'+esc(s.verb)+'</div>';
    n.addEventListener("click", function(){
      var el = document.getElementById("stage-"+s.key);
      if(el){ el.scrollIntoView({behavior:"smooth",block:"start"}); flash(el); }
    });
    pipe.appendChild(n);
  });

  function flash(el){
    el.style.transition="box-shadow .25s"; el.style.boxShadow="0 0 0 2px var(--brand)";
    setTimeout(function(){ el.style.boxShadow="none"; },700);
  }

  // chips
  var chips = document.getElementById("chips");
  var activeFilter = "all";
  function makeChip(key,label){
    var c = document.createElement("button");
    c.className = "chip"+(key==="all"?" active":"");
    c.textContent = label; c.setAttribute("data-key",key);
    c.addEventListener("click", function(){
      activeFilter = key;
      [].forEach.call(chips.children,function(x){ x.classList.toggle("active", x.getAttribute("data-key")===key); });
      render();
    });
    chips.appendChild(c);
  }
  makeChip("all","All");
  STAGES.forEach(function(s){ makeChip(s.key, s.name); });

  // stages + cards
  var stagesEl = document.getElementById("stages");
  var searchEl = document.getElementById("search");
  var noresult = document.getElementById("noresult");

  function render(){
    var q = (searchEl.value||"").trim().toLowerCase();
    stagesEl.innerHTML = "";
    var anyShown = false;

    STAGES.forEach(function(s){
      if(activeFilter!=="all" && activeFilter!==s.key) return;
      var matches = s.tools.filter(function(t){
        if(!q) return true;
        return (t.nm+" "+t.tag+" "+t.desc).toLowerCase().indexOf(q) > -1;
      });
      if(matches.length===0) return;
      anyShown = true;

      var sec = document.createElement("div");
      sec.className = "stage"; sec.id = "stage-"+s.key;
      var cards = matches.map(function(t){
        return (
          '<a class="card" style="--c:'+s.color+'" href="'+ghSearch(t.nm)+'" target="_blank" rel="noopener noreferrer">'+
            '<div class="top">'+
              '<div class="ico" style="--c:'+s.color+'">'+initial(t.nm)+'</div>'+
              '<div class="nmrow"><span class="nm">'+esc(t.nm)+'</span><span class="tag" style="--c:'+s.color+'">'+esc(t.tag)+'</span></div>'+
            '</div>'+
            '<div class="desc">'+esc(t.desc)+'</div>'+
            '<div class="foot">'+
              '<span class="stars">★ <b>'+esc(t.stars)+'</b> source stars</span>'+
              '<span class="src">View source '+
                '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M7 17 17 7M9 7h8v8"/></svg>'+
              '</span>'+
            '</div>'+
          '</a>'
        );
      }).join("");

      sec.innerHTML =
        '<div class="stage-head">'+
          '<span class="stage-badge" style="background:'+s.color+'"></span>'+
          '<h3>'+esc(s.name)+'</h3>'+
          '<span class="verb">'+esc(s.verb)+'</span>'+
          '<span class="cnt">'+matches.length+' tool'+(matches.length>1?"s":"")+'</span>'+
        '</div>'+
        '<div class="grid">'+cards+'</div>';
      stagesEl.appendChild(sec);
    });

    noresult.style.display = anyShown ? "none" : "block";
  }

  searchEl.addEventListener("input", render);
  render();

  // mobile menu
  var menuBtn = document.getElementById("menuBtn");
  var links = document.getElementById("links");
  if(menuBtn){ menuBtn.addEventListener("click", function(){ links.classList.toggle("open"); }); }
  [].forEach.call(links.querySelectorAll("a"), function(a){
    a.addEventListener("click", function(){ links.classList.remove("open"); });
  });

  document.getElementById("yr").textContent = new Date().getFullYear();
})();
