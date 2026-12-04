// Illustrative SDK consumer, intentionally not a compilable program before framework implementation.
import { TenantEntity, TenantRepository, Entity, Property } from '@comlino/core/database';
import { TenantCrudService } from '@comlino/console';
import type { ContributionRegistrar, AuthorizationContext } from '../extension-contract.js';
@Entity({ tableName: 'crm_customer' })
export class CustomerEntity extends TenantEntity {
  @Property({ type:'string', length:128 }) name!:string;
  @Property({ type:'string', length:32 }) status = 'ACTIVE';
}
export class CustomerRepository extends TenantRepository<CustomerEntity> {}
export class CustomerService extends TenantCrudService<CustomerEntity> {
  async disable(authz:AuthorizationContext,id:string) {
    const customer=await this.requireById(authz,id);
    customer.status='DISABLED';
    await this.save(authz,customer);
  }
}
export function contribute(registrar:ContributionRegistrar) {
  registrar.entities([CustomerEntity]);
  registrar.migrations('./migrations');
  registrar.resources(['list','read','create','update','disable','export'].map(action=>({code:`crm.customer:${action}`,labelKey:`crm.customer.${action}`,scope:'tenant',targets:['portal']})));
}
