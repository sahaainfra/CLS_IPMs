# Model requirements sheet

What the designer must deliver so that the ERP can use a BIM model. The sheet stands on the tab Requirements of every model, one sheet for each project, and prints as PDF and Excel with the sign-off of the project. The Planning Engineer or the BIM Coordinator changes a line, adds a line and writes the clause and page of the contract beside it.

| Code | Requirement | Why the ERP needs it |
| --- | --- | --- |
| SCHEMA | Export the model file (.ifc) in the format IFC4 or IFC2X3 | Other formats are not read |
| QUANTITIES | Switch on the base quantities. In Revit the export setting is "Export base quantities" | The stated quantity is compared with the BOQ |
| LEVELS | Split walls and columns by level | Progress and billing run floor by floor |
| STOREYS | Make every floor a building storey, with the same name as the location in the ERP | Elements find their location |
| TAGS | Fill the mark or tag of every element | People on site name an element by its mark |
| PROPERTIES | Fill the material, the grade (M30), the size and the wall thickness on every element | The BOQ item is found by them |
| ONE_MATERIAL | One element has one material. A sunshade is not part of the block wall, and a stair is drawn as a stair | One element is counted in one BOQ item |
| BOQ_CODES | Write the BOQ item code on each element as a classification, where the designer agrees to do it | The match then needs no guess |
| SAME_GUID | The same element keeps its GUID between revisions. Export again from the same model, never from a redrawn one | Progress and links stay with the element |
| ONE_FILE | One file for each building and discipline | Versions stay comparable |
| STEEL | Model the reinforcement only where the contract asks for it | Bar bending schedules stay the source of steel |

Status of a line: Not checked yet, Done, Not done, Not needed. A person sets it today. ERP-463 sets it from the file with `markRequirement` and the sheet then names the version that was read.

The lines are in `requirementLines` of `src/shared/bim.js`, their Telugu and Hindi words in `src/shared/words/text/bim.json`. A project keeps only the lines it changed in `bim_requirements`. The option `bim.opt.requirements_sheet` switches the sheet off for the company.

A Revit (.rvt), Navisworks (.nwd), SketchUp (.skp) or zip file is refused with "Ask the designer for the .ifc file. A Revit or ArchiCAD file cannot be opened here".

On screens and papers the file format is called "model file (.ifc)", because IFC means Issued For Construction in this ERP.
