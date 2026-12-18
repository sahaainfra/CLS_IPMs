// Form definition: destination register, followed by the fields of a local draft.
export const forms = {
  5: [3],
  38: [37],
  8: [
    6,
    "Designation",
    "Positions:number",
    "Required by:date",
    "Justification",
  ],
  12: [
    11,
    "Candidate name",
    "Designation",
    "Annual pay (₹):number",
    "Joining date:date",
  ],
  15: [14, "Shift name", "Start:time", "End:time", "Break minutes:number"],
  17: [16, "Policy name", "Grace minutes:number", "Minimum hours:number"],
  18: [16, "Employee", "Policy", "Effective from:date"],
  20: [25, "Crew", "Headcount:number", "Punch date:date", "Time:time"],
  21: [25, "Staff code", "Time:time"],
  26: [
    28,
    "Attendance date:date",
    "Corrected in:time",
    "Corrected out:time",
    "Reason",
  ],
  27: [28, "Work date:date", "Hours:number", "Reason"],
  30: [31, "Leave type", "From:date", "Until:date", "Reason"],
  46: [44, "Profile field", "Requested value", "Reason"],
  47: [44, "Letter type", "Purpose", "Needed by:date"],
  58: [56, "Goal", "Target", "Due date:date"],
  59: [60, "Employee", "Review period", "Review notes"],
  61: [56, "Team member", "Meeting date:date", "Feedback"],
  64: [
    63,
    "Expense type",
    "Amount (₹):number",
    "Expense date:date",
    "Description",
  ],
  65: [63, "Destination", "From:date", "Until:date", "Purpose"],
  66: [63, "Purpose", "Amount (₹):number", "Required by:date"],
  70: [71, "Last working day:date", "Reason"],
  75: [74, "Subject", "Incident date:date", "Details"],
};
export const links = {
  1: [2, 3, 37, 19, 23, 32, 49, 68],
  2: [3, 37],
  3: [5],
  6: [8, 7],
  7: [9],
  9: [10],
  10: [12],
  11: [12],
  13: [5],
  14: [15],
  16: [17, 18],
  22: [26],
  23: [19, 20, 21],
  24: [25],
  25: [26, 27],
  28: [29],
  31: [30],
  32: [33],
  33: [34],
  35: [36],
  37: [38, 43],
  40: [41],
  44: [45, 46, 47, 31, 54, 56, 63, 70, 74],
  45: [19, 26],
  48: [3, 32],
  49: [50],
  50: [51],
  52: [53],
  54: [49],
  56: [58, 61],
  57: [60],
  60: [59],
  63: [64, 65, 66],
  67: [68],
  71: [72],
  72: [73],
  74: [75, 76],
  77: [78],
};
export const settings = [29, 35, 36, 42, 55, 62, 69];
export const records = [7, 10, 13, 41, 50, 72, 76];
export const matrix = [33, 52, 57];
export const samples = {
  1: [
    "Lakeview site|34 staff · 288 workers|305 present",
    "Bridge site|18 staff · 158 workers|169 present",
  ],
  6: [
    "Site engineer|Tower C · 2 openings|Manager review",
    "Surveyor|Road works · 1 opening|Urgent",
  ],
  7: [
    "Site engineer|Tower C · Required 02 Jan|Manager review",
    "Surveyor|Urgent · Swathi G|No candidates yet",
  ],
  9: [
    "Rohit N|Site engineer · CV received|Screening",
    "Uma A|Planning engineer · 22 Dec|Interview",
  ],
  10: [
    "Rohit N|Site engineer · 3 years|Screening",
    "Uma A|Planning engineer · 5 years|Interview",
  ],
  11: [
    "Rohit N|Site engineer · 02 Jan|Draft",
    "Uma A|Planning engineer · 05 Jan|Review",
  ],
  13: [
    "Naveen K|Identity and bank details|HR check",
    "Anil B|Site induction and safety kit|Pending",
  ],
  14: [
    "Day shift|08:00 – 17:00 · 60 min break|Active",
    "Night shift|20:00 – 05:00 · 60 min break|Active",
  ],
  16: [
    "Office hours|8 hours · 10 min grace|Active",
    "Bridge roster|8 hours · 15 min grace|Active",
  ],
  22: [
    "Kiran J|Missing out punch · 17 Dec|Needs review",
    "Anil B|Late arrival · 18 Dec|Late",
  ],
  28: [
    "Kiran J|Regularisation · 17 Dec|Manager review",
    "Padma L|Overtime · 2 hours|Waiting",
  ],
  29: [
    "December 2026|Resolve missing punches before lock|Open",
    "December 2026|Review overtime before lock|Open",
  ],
  31: [
    "Casual leave|24 – 26 Dec · 3 days|Waiting",
    "Annual leave|04 Jan · 1 day|Draft",
  ],
  32: [
    "Kiran J|24 – 26 Dec · 3 days|Needs approval",
    "Padma L|04 Jan · 1 day|Manager check",
  ],
  33: ["Kiran J|24 – 26 Dec|Casual leave", "Padma L|04 Jan|Annual leave"],
  34: [
    "Kiran J|12 entitled · 4 used|8 days left",
    "Padma L|12 entitled · 3 used|9 days left",
  ],
  35: [
    "Casual leave|12 days per year · Manager approval|Active",
    "Annual leave|18 days per year · Carry forward|Active",
  ],
  36: [
    "2026 leave balances|Review unused days|In review",
    "2026 leave balances|Review carry-forward cap|Open",
  ],
  40: [
    "Lakeview Staffing|CLRA · 31 Mar 2027|Valid",
    "Krishna Labour|CLRA · 30 Dec 2026|Expiring",
  ],
  41: [
    "Lakeview Staffing|Licence valid to 31 Mar 2027|Valid",
    "Krishna Labour|Licence ends 30 Dec 2026|Expiring",
  ],
  42: [
    "Mason|₹950 per day · Sample rate|Skilled",
    "Helper|₹650 per day · Sample rate|Unskilled",
  ],
  44: [
    "My requests|Profile and employment letters|Lakeview",
    "My requests|Leave and expenses|NH-44",
  ],
  45: ["18 Dec|08:04 – 17:00|Present", "17 Dec|08:02 – 17:05|Present"],
  48: ["Naveen K|Site engineer|Onboarding", "Anil B|Site engineer|Active"],
  49: [
    "New workers induction|16 Dec · 18 workers|Done",
    "Working at height|21 Dec · 12 workers|Scheduled",
  ],
  50: [
    "New workers induction|18 workers · ID cards printed|Done",
    "Working at height|12 workers · Harness checks|Scheduled",
  ],
  51: [
    "Kiran J|First aid · 04 Jan 2027|Due",
    "Anil B|Rigging · 30 Apr 2027|Valid",
  ],
  52: ["Naveen K|Surveying|Intermediate", "Anil B|Rigging|Advanced"],
  53: [
    "Site induction|18 of 18 completed|Done",
    "Working at height|8 of 12 completed|Pending",
  ],
  54: [
    "First aid|04 Jan · Training room|Booked",
    "Bridge safety|21 Dec · Site office|Scheduled",
  ],
  55: [
    "Site induction|All new workers · Once|Mandatory",
    "Working at height|Annual refresher|Mandatory",
  ],
  56: [
    "Site quality|December · 94% of target|On track",
    "Progress reporting|Weekly · 88% of target|Review",
  ],
  57: ["Naveen K|Site quality|94%", "Anil B|Reporting|88%"],
  60: [
    "Naveen K|Q4 2026 · Self assessment|Draft",
    "Anil B|Q4 2026 · Manager|Waiting",
  ],
  62: [
    "Site quality|Defects closed · Quarterly|Active",
    "Daily reporting|Reports on time · Monthly|Active",
  ],
  63: [
    "Site travel|17 Dec · ₹1,200|Waiting",
    "Travel advance|20 Dec · ₹5,000|In review",
  ],
  67: [
    "Kiran J|Taxi · ₹1,200|Manager check",
    "Padma L|Travel advance · ₹5,000|Waiting",
  ],
  68: [
    "Local travel|December · 12 claims|₹14,400",
    "Site visits|December · 8 claims|₹24,000",
  ],
  69: [
    "Local travel|Receipt above ₹500|Active",
    "Site allowance|Daily cap ₹1,500|Active",
  ],
  71: ["Raju P|Last day 31 Dec|Clearance", "Gita M|Last day 10 Jan|Notice"],
  72: [
    "Raju P|31 Dec · Return laptop|Clearance",
    "Gita M|10 Jan · Handover|Notice",
  ],
  73: [
    "Asset return|Laptop and badge · 31 Dec|Pending",
    "Site handover|Keys and tools · 10 Jan|Waiting",
  ],
  74: [
    "GR-101|Roster query · 17 Dec|Open",
    "GR-102|Transport concern · 18 Dec|Review",
  ],
  76: [
    "GR-101|Roster query · HR owner|Open",
    "GR-102|Transport concern · Site manager|Review",
  ],
  77: [
    "DC-101|Attendance review · 16 Dec|Open",
    "DC-102|Safety review · 17 Dec|Waiting",
  ],
  78: [
    "DC-101|Attendance clarification|Response due",
    "DC-102|Safety briefing|Scheduled",
  ],
};
