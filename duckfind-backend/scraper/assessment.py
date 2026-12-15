"""Deterministic, evidence-backed labels shared by every local collector."""
from __future__ import annotations

import hashlib
import re


def pattern(text):
    return re.compile(text, re.I)


DOCTORAL = pattern(r"\b(?:(?:ph\.?d\.?|dphil)[ -](?:studentships?|students?|candidates?|projects?|positions?|researchers?|programmes?|scholarships?|in)\b|doctoral (?:student|researcher|candidate|position|fellow|programme|network)|"
                   r"doktorand\w*|promovendus|doctorant\w*|dottorato|predoctoral (?:researcher|position|fellow)|doctorando|doutoramento|doktorant\w*)\b")
OTHER_ROLE = pattern(r"post[ -]?doc|postdok|\b(?:professor|internship|intern|graduate scheme|phd required|phd student intern)\b")
TOPICS = {
    "Cancer & oncology": pattern(r"cancer|oncolog|onkolog|tumou?r|leuka?emia|lymphoma|melanoma|carcinoma|krebsforsch|oncólog"),
    "Microbiology": pattern(r"microbio|mikrobio|microbial|bacteriolog|virolog|infectious disease|infektions|pathogen"),
    "Immunology": pattern(r"immunolog|immunotherap|immuno[ -]?oncolog|immune signall?ing|innate immun|immunbiolog|inmunolog"),
    "Genomics & precision medicine": pattern(r"genom(?:ic|ik|ique|e science)|precision (?:medicine|oncology)|cancergenom|genomforsk|genómic"),
    "Clinical research": pattern(r"clinical (?:research|stud(?:y|ies)|trials?|operations|project)|study start[ -]up|pharmacovigilance|drug safety|trial coordinator|recherche clinique|klinische (?:forschung|studien)|ensayos clínicos"),
    "Cell & molecular biology": pattern(r"cell (?:death|biology)|molecular biology|molekylärbiologi|molekularbiolog|biologie moléculaire|translational (?:research|medicine)"),
    "Biotech & drug development": pattern(r"biotech|biopharma|drug (?:development|discovery)"),
    "Science communication": pattern(r"(?:science|scientific|medical) (?:communicat|writ)|medical affairs"),
    "Laboratory research": pattern(r"\blab(?:oratory)? (?:assistant|technician|scientist|analyst|intern|support)|laboratorieingenjör|laborant|laborassist|technicien\w* (?:de |en )?laboratoire|laboratorium(?:medewerker|analist)|técnico (?:de )?laboratorio|flow cytometry|microscopy"),
}
LIFE = pattern(r"biomedicin|biomedical|bioinformati|computational biology|biological sciences|life sciences|"
               r"pharmacolog|biochemistry|biochemist|biologics|translational biology|geneticist|histolog|biobank|biotechnolog|"
               r"diagnostic scientist|clinical scientist|molecular genetics|cellular biology|toxicolog|drug design|DMPK")
CROSSOVER = pattern(r"bioinformati|computational (?:biology|oncology|genetic|drug)|biostatistic|clinical data|health informatics|"
                    r"computational (?:biomedicine|genomics)|biological data|cheminformati|biomedical informatics")
ADVANCED = pattern(r"post[ -]?doc|postdok|professor|läkare|överläkare|sjukskötersk|avdelningschef|oncologists?\b|medical monitor|clinical research fellow|principal (?:scientist|investigator)|\b(?:physician|registered nurse|clinician|senior|head of|director|lead|manager|consultant|group leader)\b")
ENTRY = pattern(r"\b(?:assistant|coordinator|junior|trainee|intern|internship|technician|graduate|forskningsassistent|praktikant|stage|alternance|entry.level|technicien\w*|laborant\w*)\b")
DOCTORATE_REQUIRED = pattern(r"\b(?:must (?:have|hold)|requires?|required:|essential:) (?:a |an )?(?:completed )?(?:Ph\.?D|doctorate)\b|\b(?:Ph\.?D|doctorate) (?:is )?required\b")
TECH = pattern(r"développeu|entwickler|desarrollador|programista|développement logiciel|informaticien|informatik|informatique|informatica|analityk danych|analista (?:de )?datos|software|full[ -]?stack|front[ -]?end|back[ -]?end|developer|\banalytics? engineer|"
               r"\bdata (?:engineer|scien|anal|platform)|computer (?:science|and information sciences)|machine learning|computer vision|cybersecurity|cryptography|deep learning|artificial intelligence|"
               r"\b(?:AI|ML|LLM|DevOps|DevSecOps|cloud|infrastructure|platform|site reliability|systems?|security|"
               r"forward deployed|analytics|business intelligence|BI|ETL|database|MLOps|QA|test automation) (?:research |platform )?engineer|"
               r"\b(?:AI|ML|LLM) research|\b(?:SRE|SWE|LLMs?|MLOps|DevOps)\b|data architect|data warehous|business intelligence|"
               r"informatics|bioinformati|datavetenskap|datalogi|mjukvaru|maskininlärning|systemutvecklare|dataanalytiker")
# A title naming a laboratory is a bench role, whatever software the description mentions.
LAB_TITLE = pattern(r"\blaborat\w*|\blaborant\w*|\blab (?:assistant|technician|scientist|analyst|support|manager)\b")
# A bare "analyst" is usually finance, risk or operations. Keep the technical kinds.
TECH_ANALYST = pattern(r"\b(?:business|business systems|systems?|IT|BI|product|technical|functional|network|web|"
                       r"security|cyber ?security|cyber|infosec|information security|SOC|threat intelligence|incident response|"
                       r"quantitative|quant|reporting|insights?|digital|CRM|ERP|SAP|ServiceNow|Salesforce|integration) analyste?\b|"
                       r"cybersécurité|cybersicherheit")
RESEARCH = pattern(r"research|technician|assistant|scientist|forsk|laborator|doctoral|studentship|investigator|clinical|study coordinat")
NO = pattern(r"\b(?:cannot|can.t|will not|do not|does not|unable to|not (?:currently )?able to|won.t) "
             r"(?:(?:currently|provide|offer|support|be able to|provide any) )?(?:visa |work visa |immigration )?sponsor(?:ship| (?:a |your )?visa| this role)|"
             r"\bno (?:visa |immigration )?sponsorship\b|(?:visa )?sponsorship (?:is |will be )?(?:not (?:available|provided|offered|possible)|unavailable)|"
             r"\bwithout (?:the need for )?(?:visa |immigration )?sponsorship\b")
MAYBE = pattern(r"sponsorship (?:may|might|can|could) be (?:considered|available|possible|offered)|"
                r"(?:may|might|could) (?:be able to )?(?:offer |provide )?(?:visa )?sponsor|"
                r"(?:not|n.t) (?:able to )?(?:successfully )?sponsor visas for every|"
                r"(?:visa )?sponsorship (?:is )?(?:subject to|conditional|on a case)")
YES = pattern(r"\bwe (?:can|do|will) sponsor (?:your |a )?visas?\b|"
              r"\bwe (?:can |will )?(?:provide|offer) visa sponsorship\b|"
              r"\bvisa sponsorship (?:& relocation )?(?:is |will be )?(?:available|provided|offered)\b")
RIGHTS = pattern(r"\b(?:must|need to|required to) (?:already )?(?:have (?:the )?(?:right|permission|authori[sz]ation) to work|be (?:legally )?authori[sz]ed to work)")
INTERNATIONAL = pattern(r"international (?:students|applicants|candidates|fees)|overseas (?:students|applicants|fees)|"
                        r"all nationalities|home fees?|UK (?:nationals|residents|students) only|EU (?:nationals|citizens) only")
OPEN = pattern(r"(?<!not )open to (?:applicants (?:of|from) )?all nationalities|"
               r"international (?:candidates|students|applicants) (?:are )?(?:welcome|eligible|encouraged to apply)")
RESTRICTED = pattern(r"\b(?:UK|EU|British) (?:nationals|citizens) only\b|"
                     r"international (?:applicants|students|candidates) (?:are )?(?:not eligible|ineligible)|"
                     r"\bmust (?:hold|have) (?:UK|EU|British) citizenship")
HOME = pattern(r"\bhome(?:[- ]rate)? (?:tuition )?fees?\b")
OVERSEAS = pattern(r"(?:international|overseas) (?:tuition )?fees? (?:are )?(?:fully )?covered\b")
FUNDING = pattern(r"\bstipend\b|tuition fees?|fully funded|doctoral student salary|monthly salary|doktorandlön|månadslön|funding (?:includes|covers|is available)")
SENTENCE = re.compile(r"(?<=[.!?])\s+|[\r\n]+")


def evidence(text, match):
    # Store only an exact excerpt, even when a feed provides one very long paragraph.
    return text[max(0, match.start()-90):match.end()+120].strip()


def assess(title, description, doctoral_feed=False):
    phd = bool((doctoral_feed or DOCTORAL.search(title)) and not OTHER_ROLE.search(title)
               and not DOCTORATE_REQUIRED.search(description))
    core = ("Cancer & oncology", "Microbiology", "Immunology")
    # Decide the job family from the role first. An employer's research area
    # or technology stack in the introduction is not a job requirement.
    crossover = bool(CROSSOVER.search(title))
    title_topics = [name for name, regex in TOPICS.items() if regex.search(title)]
    if LAB_TITLE.search(title) and "Laboratory research" not in title_topics:
        title_topics.append("Laboratory research")
    science = bool(crossover or title_topics or LIFE.search(title))
    tech_title = re.sub(r"\bbusiness developer\b", "", title, flags=re.I)
    if science or re.search(r"\b(?:chemistry|quality control|qc|chemical|analytical)\b|laborat", title, re.I):
        tech_title = re.sub(r"\banalyst\b", "", tech_title, flags=re.I)
    computing = bool(crossover or TECH.search(tech_title) or TECH_ANALYST.search(tech_title) or
                     (phd and re.search(r"\bAI\b|information systems", title)))
    topics = title_topics.copy()
    if phd or RESEARCH.search(title):
        intro = description[:900]
        if not phd:
            # Swedish university introductions can list an entire faculty's subjects.
            intro = re.sub(r"(?:Institutionen för|utbildningsprogram i)[^.\n]+", "", intro, flags=re.I)
        if not computing or science or phd:
            for name, regex in TOPICS.items():
                if name not in topics and regex.search(description if phd and name in core else intro):
                    topics.append(name)
            science = science or bool(topics) or bool(LIFE.search(intro))
        if not science or phd:
            computing = computing or bool(TECH.search(intro))
        # Generic academic titles can have the discipline only in the abstract.
        if not computing and not title_topics and not LIFE.search(title) and CROSSOVER.search(intro):
            science = computing = True
    fields = (["life"] if science else []) + (["computing"] if computing else [])
    direct = any(TOPICS[name].search(title) for name in core)
    early = phd or ENTRY.search(title)
    priority = 2
    if not phd and (ADVANCED.search(title) or DOCTORATE_REQUIRED.search(description)):
        priority = 4
    elif direct:
        priority = 0 if early else 1
    elif early and topics and topics != ["Laboratory research"]:
        priority = 1
    elif not early or not topics:
        priority = 3
    quotes = {}
    if phd and FUNDING.search(title):
        quotes["funding"] = title
    for sentence in SENTENCE.split(description):
        if not sentence:
            continue
        if "sponsor" in sentence.lower() and not sentence.rstrip().endswith("?"):
            for key, regex in (("conditional", MAYBE), ("unavailable", NO), ("offered", YES)):
                hit = regex.search(sentence)
                if hit:
                    quotes.setdefault(key, evidence(sentence, hit))
                    break
        for key, regex in (("workRights", RIGHTS), ("international", INTERNATIONAL), ("funding", FUNDING),
                           ("welcome", OPEN), ("restricted", RESTRICTED), ("homeFees", HOME), ("overseasFees", OVERSEAS)):
            if key not in quotes and (hit := regex.search(sentence)):
                quotes[key] = evidence(sentence, hit)
    scoped = r"for (?:fellows|this (?:role|position))"
    if (re.search(scoped, quotes.get("unavailable", ""), re.I)
            and not re.search(scoped, quotes.get("offered", ""), re.I)):
        status = "unavailable"
    elif "unavailable" in quotes and ("offered" in quotes or "conditional" in quotes):
        status = "conflicting"
    else:
        status = next((key for key in ("unavailable", "conditional", "offered") if key in quotes), "unknown")
    # A long identical description helps recognise reposts under a new source ID.
    body = " ".join(description.casefold().split())
    digest = hashlib.sha256(body.encode()).hexdigest() if len(body) >= 300 else None
    return {"descriptionHash": digest, "kind": "phd" if phd else "job", "fields": fields, "sponsorship": status,
            "topics": topics, "lifePriority": priority, "evidence": quotes,
            "earlyCareer": phd or (early and priority != 4), "ruleVersion": 6}
