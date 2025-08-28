import Ajv from 'ajv';
import addFormats from 'ajv-formats';

const schema = {
	type: 'object',
	required: ['name', 'nodes', 'connections'],
	properties: {
		name: { type: 'string', minLength: 1 },
		nodes: {
			type: 'array',
			items: {
				type: 'object',
				required: ['id', 'name', 'type', 'parameters'],
				properties: {
					id: { type: 'string' },
					name: { type: 'string' },
					type: { type: 'string' },
					parameters: { type: 'object' },
				}
			}
		},
		connections: { type: 'object' },
		meta: { type: 'object', additionalProperties: true }
	},
	additionalProperties: true
};

const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);
const validate = ajv.compile(schema);

export function validateWorkflowJson(json) {
	const ok = validate(json);
	return { ok, errors: ok ? [] : validate.errors };
}